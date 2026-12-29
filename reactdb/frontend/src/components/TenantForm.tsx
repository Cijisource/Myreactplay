import { useState, useRef, useMemo, useEffect } from 'react';
import { createWorker, PSM } from 'tesseract.js';
import { apiService, getFileUrl } from '../api';
import { TenantWithOccupancy } from './TenantManagement';
import './TenantForm.css';
import './ManagementStyles.css';

interface TenantFormProps {
  tenant?: TenantWithOccupancy | null;
  onSubmit: (data: Omit<TenantWithOccupancy, 'id'>) => Promise<void>;
  onCancel: () => void;
  cardMode?: boolean;
  initialRoomId?: number | null;
}

interface FilePreview {
  file: File;
  preview: string;
  name: string;
}

interface ExistingFile {
  url: string;
  field: string; // 'photoUrl', 'photo2Url', etc.
}

const MAX_PHOTOS = 10;
const MAX_PROOFS = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

const INDIAN_STATES_AND_TERRITORIES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh',
  'Lakshadweep', 'Puducherry',
];

const createEnhancedOcrImage = async (file: File): Promise<HTMLCanvasElement> => {
  const image = await createImageBitmap(file);
  const scale = Math.min(2, 3000 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) {
    image.close();
    throw new Error('Unable to prepare image for OCR.');
  }
  try {
    context.filter = 'grayscale(1) contrast(1.35)';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    image.close();
  }
  return canvas;
};

interface AadhaarDetails {
  name: string;
  address: string;
  city: string;
}

const extractAadhaarDetails = (text: string): AadhaarDetails => {
  const normalizedText = text.replace(/\r/g, '\n').replace(/[ \t]+/g, ' ');
  const lines = normalizedText
    .split(/\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const headerPattern = /^(government of india|govt\.? of india|uidai|aadhaar|unique identification authority|dob|date of birth|year of birth|male|female|transgender)\b/i;
  const cleanName = (value: string): string => value
    .replace(/\b(?:dob|date of birth|year of birth|gender|male|female|transgender|address|aadhaar)\b.*$/i, '')
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, '')
    .replace(/^(?:government of india|govt\.? of india|uidai|unique identification authority)\s*/i, '')
    .replace(/^\s*(?:name\s*[:\-]?\s*)/i, '')
    .trim();
  const labeledName = normalizedText.match(/\bname\b\s*[:\-]?\s*([^\n]+)/i)?.[1] || '';
  const separateNameLabelIndex = lines.findIndex((line) => /^name\s*[:\-]?\s*$/i.test(line));
  let name = cleanName(labeledName) ||
    (separateNameLabelIndex >= 0 ? cleanName(lines[separateNameLabelIndex + 1] || '') : '');

  if (!name) {
    const identityLineIndex = lines.findIndex((line) =>
      /\b(dob|date of birth|year of birth|male|female|transgender)\b/i.test(line)
    );
    const candidateLines = identityLineIndex >= 0
      ? lines.slice(0, identityLineIndex).reverse()
      : lines;
    name = candidateLines
      .map(cleanName)
      .find((line) =>
        !headerPattern.test(line) &&
        !/\d/.test(line) &&
        !/[,:]/.test(line) &&
        !/\b(?:s\/o|d\/o|w\/o|c\/o|care of|house|street|road|village|district|state|pin)\b/i.test(line) &&
        /^[\p{L}][\p{L} .'-]{1,60}$/u.test(line) &&
        line.split(/\s+/).length <= 5
      ) || '';
  }

  const addressMatch = normalizedText.match(/\baddress\b\s*[:\-]?\s*([\s\S]*)/i);
  const relationshipLineIndex = lines.findIndex((line) =>
    /\b(?:s\/o|d\/o|w\/o|c\/o|care of|son of|daughter of|wife of)\b/i.test(line)
  );
  const addressText = addressMatch?.[1] ||
    (relationshipLineIndex >= 0 ? lines.slice(relationshipLineIndex).join('\n') : '');
  let address = '';
  if (addressText) {
    const addressLines: string[] = [];
    for (const line of addressText.split(/\n/).map((value) => value.trim()).filter(Boolean)) {
      if (
        /\b(vid|virtual id|aadhaar no|aadhaar number|unique identification authority|www\.uidai)\b/i.test(line) ||
        /(?:\d[\s-]*){12,}/.test(line) ||
        (/^[\d\s-]+$/.test(line) && line.replace(/\D/g, '').length >= 4)
      ) break;
      const cleanedLine = line.replace(/^address\b\s*[:\-]?\s*/i, '').trim();
      if (cleanedLine) addressLines.push(cleanedLine);
    }
    address = addressLines.join(', ');
  }

  let city = address.match(
    /\b(?:district|dist\.?|city|town|village)\s*[:\-]?\s*([^,;\n]+?)(?=\s+\b(?:state|pin(?:code)?|postal code)\b|[,;]|$)/i
  )?.[1]?.trim() || '';
  if (!city) {
    const statePattern = new RegExp(`\\b(?:${INDIAN_STATES_AND_TERRITORIES.join('|')})\\b`, 'i');
    const stateMatch = statePattern.exec(address);
    if (stateMatch?.index !== undefined) {
      const locationSegments = address.slice(0, stateMatch.index)
        .split(/[,;\n]/)
        .map((segment) => segment.trim())
        .filter(Boolean);
      const lastSegment = locationSegments[locationSegments.length - 1] || '';
      const candidate = lastSegment.replace(/^(?:district|city|town|village)\s*[:\-]?\s*/i, '').trim();
      if (
        locationSegments.length > 1 &&
        candidate.length > 1 &&
        candidate.length <= 60 &&
        !/\d/.test(candidate) &&
        !/\b(?:house|street|road|lane|layout|cross|ward|post office)\b/i.test(candidate)
      ) {
        city = candidate;
      }
    }
  }
  return { name, address, city };
};

export default function TenantForm({
  tenant,
  onSubmit,
  onCancel,
  cardMode = false,
  initialRoomId = null
}: TenantFormProps) {
  const getDefaultCheckoutDate = (baseDate?: string): string => {
    const date = baseDate ? new Date(baseDate) : new Date();
    date.setMonth(date.getMonth() + 9);
    return date.toISOString().split('T')[0];
  };
  const tenantRoomIds = tenant?.roomIds?.length
    ? tenant.roomIds.map(String)
    : tenant?.roomId
      ? [String(tenant.roomId)]
      : [];

  const [formData, setFormData] = useState({
    name: tenant?.name || '',
    phone: tenant?.phone || '',
    address: tenant?.address || '',
    city: tenant?.city || '',
    roomId: initialRoomId ? String(initialRoomId) : '',
    roomIds: tenantRoomIds,
    roomRent: '',
    advanceAmount: '',
    checkInDate: '',
    checkOutDate: tenant?.checkOutDate ?? (!tenant ? getDefaultCheckoutDate() : ''),
  });
  const roomSelectionChanged = Boolean(tenant?.id) && (
    formData.roomIds.length !== tenantRoomIds.length ||
    formData.roomIds.some((roomId) => !tenantRoomIds.includes(roomId))
  );

  const [photos, setPhotos] = useState<FilePreview[]>([]);
  const [proofs, setProofs] = useState<FilePreview[]>([]);
  const [deletedPhotoFields, setDeletedPhotoFields] = useState<Set<string>>(new Set());
  const [deletedProofFields, setDeletedProofFields] = useState<Set<string>>(new Set());
  const [replacementPhotos, setReplacementPhotos] = useState<Map<string, FilePreview>>(new Map());
  const [replacementProofs, setReplacementProofs] = useState<Map<string, FilePreview>>(new Map());
  const [replacingPhotoField, setReplacingPhotoField] = useState<string | null>(null);
  const [replacingProofField, setReplacingProofField] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  
  // Phone validation states
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [isCheckingPhone, setIsCheckingPhone] = useState(false);
  const [phoneExists, setPhoneExists] = useState(false);
  const [existingTenantName, setExistingTenantName] = useState<string | null>(null);
  const phoneCheckTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // City search states
  const [citySuggestions, setCitySuggestions] = useState<string[]>([]);
  const [isSearchingCities, setIsSearchingCities] = useState(false);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);
  const citySearchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const citySuggestionsRef = useRef<HTMLDivElement>(null);
  
  // Room selection states
  const [vacantRooms, setVacantRooms] = useState<Array<{id: number; number: string; rent: number; beds: number; lastCheckOutDate?: string | null; lastTenantName?: string | null; lastTenantPhone?: string | null; daysVacant?: number | null; vacancyStatus?: string}>>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);
  
  const photoInputRef = useRef<HTMLInputElement>(null);
  const proofInputRef = useRef<HTMLInputElement>(null);
  const replacePhotoInputRef = useRef<HTMLInputElement>(null);
  const replaceProofInputRef = useRef<HTMLInputElement>(null);
  const aadhaarInputRef = useRef<HTMLInputElement>(null);
  const [isReadingAadhaar, setIsReadingAadhaar] = useState(false);
  const [aadhaarOcrMessage, setAadhaarOcrMessage] = useState<string | null>(null);
  const [aadhaarOcrError, setAadhaarOcrError] = useState<string | null>(null);

  // Get existing photos and proofs
  const existingPhotos = useMemo<ExistingFile[]>(() => {
    if (!tenant) return [];
    return [
      { url: tenant.photoUrl, field: 'photoUrl' },
      { url: tenant.photo2Url, field: 'photo2Url' },
      { url: tenant.photo3Url, field: 'photo3Url' },
      { url: tenant.photo4Url, field: 'photo4Url' },
      { url: tenant.photo5Url, field: 'photo5Url' },
      { url: tenant.photo6Url, field: 'photo6Url' },
      { url: tenant.photo7Url, field: 'photo7Url' },
      { url: tenant.photo8Url, field: 'photo8Url' },
      { url: tenant.photo9Url, field: 'photo9Url' },
      { url: tenant.photo10Url, field: 'photo10Url' },
    ].filter((item): item is ExistingFile => !!item.url);
  }, [tenant]);

  const existingProofs = useMemo<ExistingFile[]>(() => {
    if (!tenant) return [];
    return [
      { url: tenant.proof1Url, field: 'proof1Url' },
      { url: tenant.proof2Url, field: 'proof2Url' },
      { url: tenant.proof3Url, field: 'proof3Url' },
      { url: tenant.proof4Url, field: 'proof4Url' },
      { url: tenant.proof5Url, field: 'proof5Url' },
      { url: tenant.proof6Url, field: 'proof6Url' },
      { url: tenant.proof7Url, field: 'proof7Url' },
      { url: tenant.proof8Url, field: 'proof8Url' },
      { url: tenant.proof9Url, field: 'proof9Url' },
      { url: tenant.proof10Url, field: 'proof10Url' },
    ].filter((item): item is ExistingFile => !!item.url);
  }, [tenant]);

  // Reset form when tenant changes (for edit mode switching between different tenants)
  useEffect(() => {
    setFormData({
      name: tenant?.name || '',
      phone: tenant?.phone || '',
      address: tenant?.address || '',
      city: tenant?.city || '',
      roomId: !tenant?.id && initialRoomId
        ? String(initialRoomId)
        : tenant?.roomId ? String(tenant.roomId) : '',
      roomIds: tenantRoomIds,
      roomRent: tenant?.rentFixed ? String(tenant.rentFixed) : '',
      advanceAmount: tenant?.depositReceived ? String(tenant.depositReceived) : '',
      checkInDate: tenant?.checkInDate || '',
      checkOutDate: tenant?.checkOutDate ?? (tenant ? '' : getDefaultCheckoutDate()),
    });
    setPhotos([]);
    setProofs([]);
    setDeletedPhotoFields(new Set());
    setDeletedProofFields(new Set());
    setReplacementPhotos(new Map());
    setReplacementProofs(new Map());
    setReplacingPhotoField(null);
    setReplacingProofField(null);
    setError(null);
    setUploadProgress(0);
    setPhoneError(null);
    setPhoneExists(false);
    setIsCheckingPhone(false);
    setExistingTenantName(null);
  }, [tenant?.id, initialRoomId]); // Reset when the tenant or requested room changes

  // Fetch vacant rooms on component mount
  useEffect(() => {
    const fetchVacantRooms = async () => {
      try {
        // console.log('[TenantForm] Fetching vacant rooms...');
        setIsLoadingRooms(true);
        const response = await apiService.getVacantRooms();
        // console.log('[TenantForm] Vacant rooms response:', response);
        // console.log('[TenantForm] Vacant rooms data:', response.data);
        
        let rooms = response.data || [];
        
        // If editing a tenant with current occupancy, include their current room in the list
        if (tenant?.id && tenant?.roomNumber && tenant?.roomId) {
          const currentRoomExists = rooms.some((r: any) => r.id === tenant.roomId);
          if (!currentRoomExists) {
            // Add current room to the list so tenant can keep it selected
            rooms = [{
              id: tenant.roomId,
              number: tenant.roomNumber,
              rent: tenant.rentFixed || 0,
              beds: 1, // Default value
              lastCheckOutDate: null,
              lastTenantName: tenant.name,
              lastTenantPhone: tenant.phone,
              daysVacant: 0,
              vacancyStatus: 'Currently Occupied',
            }, ...rooms];
          }
        }
        
        setVacantRooms(rooms);
        // console.log('[TenantForm] Vacant rooms set:', rooms?.length || 0);
      } catch (err) {
        console.error('[TenantForm] Error fetching vacant rooms:', err);
        if (err instanceof Error) {
          console.error('[TenantForm] Error message:', err.message);
          console.error('[TenantForm] Error stack:', err.stack);
        }
        setVacantRooms([]);
      } finally {
        setIsLoadingRooms(false);
      }
    };
    
    // Fetch for both new tenants and when editing
    // console.log('[TenantForm] Checking if should fetch vacant rooms. tenant?.id:', tenant?.id);
    fetchVacantRooms();
  }, [tenant?.id]);

  useEffect(() => {
    if (!initialRoomId || tenant?.id || isLoadingRooms) return;

    const selectedRoom = vacantRooms.find((room) => room.id === initialRoomId);
    if (!selectedRoom) return;

    const today = new Date().toISOString().split('T')[0];
    setFormData((previous) => previous.roomId === String(initialRoomId)
      ? {
          ...previous,
          roomRent: String(selectedRoom.rent || 0),
          checkInDate: previous.checkInDate || today
        }
      : previous
    );
  }, [initialRoomId, tenant?.id, vacantRooms, isLoadingRooms]);

  // Cleanup phone check timeout on unmount
  useEffect(() => {
    return () => {
      if (phoneCheckTimeoutRef.current) {
        clearTimeout(phoneCheckTimeoutRef.current);
      }
      if (citySearchTimeoutRef.current) {
        clearTimeout(citySearchTimeoutRef.current);
      }
    };
  }, []);

  // Validate phone number format and check database for duplicates
  const validatePhoneNumber = async (phone: string) => {
    setPhoneError(null);
    setPhoneExists(false);
    setExistingTenantName(null);

    // If phone is empty, clear error
    if (!phone.trim()) {
      setPhoneError(null);
      return;
    }

    // Validate phone format
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length === 0) {
      setPhoneError('Please enter at least one digit');
      return;
    }
    if (phoneDigits.length < 10) {
      setPhoneError(`Phone number must be exactly 10 digits (currently ${phoneDigits.length})`);
      return;
    }
    if (phoneDigits.length > 10) {
      setPhoneError('Phone number must be exactly 10 digits');
      return;
    }

    // Check database for duplicate (debounced)
    setIsCheckingPhone(true);
    if (phoneCheckTimeoutRef.current) {
      clearTimeout(phoneCheckTimeoutRef.current);
    }

    phoneCheckTimeoutRef.current = setTimeout(async () => {
      try {
        const response = await apiService.checkPhoneNumber(
          phone.trim(),
          tenant?.id // Exclude current tenant if editing
        );
        if (response.data.exists) {
          const conflictingName = response.data.tenantName?.trim() || 'Unknown Tenant';
          setPhoneError(`Phone number ${phone.trim()} is already registered to ${conflictingName}`);
          setExistingTenantName(conflictingName);
          setPhoneExists(true);
        } else {
          setPhoneError(null);
          setPhoneExists(false);
          setExistingTenantName(null);
        }
      } catch (err) {
        console.error('Error checking phone number:', err);
        // Don't show error for API failures, just log it
      } finally {
        setIsCheckingPhone(false);
      }
    }, 500); // Wait 500ms after user stops typing
  };

  // Search for cities
  const searchCities = async (searchQuery: string) => {
    setCitySuggestions([]);
    
    if (!searchQuery.trim()) {
      setShowCitySuggestions(false);
      return;
    }

    setIsSearchingCities(true);
    
    if (citySearchTimeoutRef.current) {
      clearTimeout(citySearchTimeoutRef.current);
    }

    citySearchTimeoutRef.current = setTimeout(async () => {
      try {
        const response = await apiService.searchCities(searchQuery.trim());
        if (response.data.cities && response.data.cities.length > 0) {
          setCitySuggestions(response.data.cities);
          setShowCitySuggestions(true);
        } else {
          setCitySuggestions([]);
          setShowCitySuggestions(false);
        }
      } catch (err) {
        console.error('Error searching cities:', err);
        setCitySuggestions([]);
        setShowCitySuggestions(false);
      } finally {
        setIsSearchingCities(false);
      }
    }, 300); // Wait 300ms after user stops typing
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const nextData = {
        ...prev,
        [name]: value,
      };

      if (name === 'checkInDate' && !tenant?.id) {
        const previousDefault = getDefaultCheckoutDate(prev.checkInDate || new Date().toISOString().split('T')[0]);
        if (!prev.checkOutDate || prev.checkOutDate === previousDefault) {
          nextData.checkOutDate = value ? getDefaultCheckoutDate(value) : '';
        }
      }

      return nextData;
    });

    // Real-time phone validation
    if (name === 'phone') {
      validatePhoneNumber(value);
    }
    
    // Real-time city search
    if (name === 'city') {
      searchCities(value);
    }
  };

  const handleSelectChange = (
    e: React.ChangeEvent<HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const nextData = {
        ...prev,
        [name]: value,
      };

      if (name === 'roomId' && value) {
        const today = new Date().toISOString().split('T')[0];
        const selectedRoom = vacantRooms.find((room) => String(room.id) === value);
        if (selectedRoom) {
          nextData.roomRent = String(selectedRoom.rent || 0);
        }
        nextData.checkInDate = today;

        if (!tenant?.id) {
          const previousDefault = getDefaultCheckoutDate(prev.checkInDate || today);
          if (!prev.checkOutDate || prev.checkOutDate === previousDefault) {
            nextData.checkOutDate = getDefaultCheckoutDate(today);
          }
        }
      }

      return nextData;
    });
  };

  const handleRoomCheckboxChange = (roomId: string, checked: boolean) => {
    const selectedRoomIds = checked
      ? [...formData.roomIds.filter((selectedId) => selectedId !== roomId), roomId]
      : formData.roomIds.filter((selectedId) => selectedId !== roomId);

    const today = new Date().toISOString().split('T')[0];
    setFormData((prev) => ({
      ...prev,
      roomIds: selectedRoomIds,
      roomRent: selectedRoomIds.length > 0
        ? (prev.roomRent || String(vacantRooms.find((room) => String(room.id) === selectedRoomIds[0])?.rent || 0))
        : '',
      checkInDate: selectedRoomIds.length > 0
        ? (prev.checkInDate || today)
        : '',
    }));
  };

  const handleSelectCity = (city: string) => {
    setFormData((prev) => ({
      ...prev,
      city: city,
    }));
    setShowCitySuggestions(false);
    setCitySuggestions([]);
  };

  const handleClickOutside = (e: React.MouseEvent) => {
    if (citySuggestionsRef.current && !citySuggestionsRef.current.contains(e.target as Node)) {
      setShowCitySuggestions(false);
    }
  };

  const validateFile = (file: File): string | null => {
    if (file.size > MAX_FILE_SIZE) {
      return `File ${file.name} exceeds 10MB limit`;
    }
    if (!file.type.startsWith('image/')) {
      return `File ${file.name} is not an image`;
    }
    return null;
  };

  const handleAadhaarImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAadhaarOcrMessage(null);
    setAadhaarOcrError(null);
    setShowCitySuggestions(false);
    if (!file) return;

    const validationError = validateFile(file);
    if (validationError) {
      setAadhaarOcrError(validationError);
      return;
    }

    setIsReadingAadhaar(true);
    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      worker = await createWorker('eng');
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
      const firstPass = await worker.recognize(file);
      const firstDetails = extractAadhaarDetails(firstPass.data.text);
      let details = firstDetails;

      if (!firstDetails.name || !firstDetails.address || !firstDetails.city) {
        try {
          const enhancedImage = await createEnhancedOcrImage(file);
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
          const secondPass = await worker.recognize(enhancedImage);
          const secondDetails = extractAadhaarDetails(secondPass.data.text);
          details = {
            name: firstDetails.name || secondDetails.name,
            address: firstDetails.address || secondDetails.address,
            city: firstDetails.city || secondDetails.city,
          };
        } catch (enhancedOcrError) {
          console.error('Enhanced Aadhaar OCR pass failed:', enhancedOcrError);
        }
      }

      const extractedFields: string[] = [];
      const nextFormData = { ...formData };
      if (details.name && !formData.name.trim()) {
        nextFormData.name = details.name;
        extractedFields.push('name');
      }
      if (details.address && !formData.address.trim()) {
        nextFormData.address = details.address;
        extractedFields.push('address');
      }
      if (details.city && !formData.city.trim()) {
        nextFormData.city = details.city;
        extractedFields.push('city');
      }
      setFormData(nextFormData);

      if (extractedFields.length) {
        const missingFields = (['name', 'address', 'city'] as const).filter((field) => !details[field]);
        const missingMessage = missingFields.length
          ? ` Could not detect ${missingFields.join(', ')}; enter those manually.`
          : '';
        setAadhaarOcrMessage(`Read ${extractedFields.join(', ')}. Please verify the values before saving.${missingMessage}`);
      } else if (details.name || details.address || details.city) {
        const missingFields = (['name', 'address', 'city'] as const).filter((field) => !details[field]);
        const missingMessage = missingFields.length
          ? ` Could not detect ${missingFields.join(', ')}; enter those manually.`
          : '';
        setAadhaarOcrMessage(`Details were recognized, but existing form values were left unchanged. Review the card and update fields if needed.${missingMessage}`);
      } else {
        setAadhaarOcrError('No name or address was recognized. Use a clear, straight-on photo; scan the front for name and the back for address.');
      }
    } catch (ocrError) {
      console.error('Aadhaar image OCR failed:', ocrError);
      setAadhaarOcrError('Could not read this image. Try a clear JPG or PNG image and try again.');
    } finally {
      if (worker) {
        try {
          await worker.terminate();
        } catch (terminationError) {
          console.error('Aadhaar OCR worker cleanup failed:', terminationError);
          setAadhaarOcrError('OCR completed, but its local worker did not close cleanly. Please close and reopen the form.');
        }
      }
      setIsReadingAadhaar(false);
    }
  };

  const handlePhotosChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    // Calculate total current count: existing + new + replacement
    const totalCurrentPhotos = (existingPhotos.length - deletedPhotoFields.size) + photos.length + replacementPhotos.size;

    const newPhotos: FilePreview[] = [];
    for (let i = 0; i < files.length; i++) {
      const projectedTotal = totalCurrentPhotos + newPhotos.length + 1;
      if (projectedTotal > MAX_PHOTOS) {
        setError(`Maximum ${MAX_PHOTOS} photos allowed. You currently have ${totalCurrentPhotos} photos. Cannot add more.`);
        break;
      }

      const file = files[i];
      const validationError = validateFile(file);
      if (validationError) {
        setError(validationError);
        continue;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const preview = event.target?.result as string;
        setPhotos((prev) => [
          ...prev,
          {
            file,
            preview,
            name: file.name,
          },
        ]);
      };
      reader.readAsDataURL(file);
    }

    if (photoInputRef.current) {
      photoInputRef.current.value = '';
    }
  };

  const handleProofsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    // Calculate total current count: existing + new + replacement
    const totalCurrentProofs = (existingProofs.length - deletedProofFields.size) + proofs.length + replacementProofs.size;

    const newProofs: FilePreview[] = [];
    for (let i = 0; i < files.length; i++) {
      const projectedTotal = totalCurrentProofs + newProofs.length + 1;
      if (projectedTotal > MAX_PROOFS) {
        setError(`Maximum ${MAX_PROOFS} proofs allowed. You currently have ${totalCurrentProofs} proofs. Cannot add more.`);
        break;
      }

      const file = files[i];
      const validationError = validateFile(file);
      if (validationError) {
        setError(validationError);
        continue;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const preview = event.target?.result as string;
        setProofs((prev) => [
          ...prev,
          {
            file,
            preview,
            name: file.name,
          },
        ]);
      };
      reader.readAsDataURL(file);
    }

    if (proofInputRef.current) {
      proofInputRef.current.value = '';
    }
  };

  const removePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const removeProof = (index: number) => {
    setProofs((prev) => prev.filter((_, i) => i !== index));
  };

  const removeExistingPhoto = (field: string) => {
    setDeletedPhotoFields((prev) => new Set([...prev, field]));
  };

  const removeExistingProof = (field: string) => {
    setDeletedProofFields((prev) => new Set([...prev, field]));
  };

  const startReplacingPhoto = (field: string) => {
    setReplacingPhotoField(field);
    replacePhotoInputRef.current?.click();
  };

  const startReplacingProof = (field: string) => {
    setReplacingProofField(field);
    replaceProofInputRef.current?.click();
  };

  const handleReplacePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replacingPhotoField) return;

    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const preview = event.target?.result as string;
      setReplacementPhotos((prev) => new Map(prev).set(replacingPhotoField, {
        file,
        preview,
        name: file.name,
      }));
      setReplacingPhotoField(null);
    };
    reader.readAsDataURL(file);

    if (replacePhotoInputRef.current) {
      replacePhotoInputRef.current.value = '';
    }
  };

  const handleReplaceProofChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replacingProofField) return;

    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const preview = event.target?.result as string;
      setReplacementProofs((prev) => new Map(prev).set(replacingProofField, {
        file,
        preview,
        name: file.name,
      }));
      setReplacingProofField(null);
    };
    reader.readAsDataURL(file);

    if (replaceProofInputRef.current) {
      replaceProofInputRef.current.value = '';
    }
  };

  const cancelReplacePhoto = (field: string) => {
    setReplacementPhotos((prev) => {
      const newMap = new Map(prev);
      newMap.delete(field);
      return newMap;
    });
  };

  const cancelReplaceProof = (field: string) => {
    setReplacementProofs((prev) => {
      const newMap = new Map(prev);
      newMap.delete(field);
      return newMap;
    });
  };

  const validateForm = (): boolean => {
    if (!formData.name.trim()) {
      setError('Name is required');
      return false;
    }
    if (!formData.phone.trim()) {
      setError('Phone number is required');
      return false;
    }
    if (!formData.city.trim()) {
      setError('City is required');
      return false;
    }
    if (!formData.address.trim()) {
      setError('Address is required');
      return false;
    }
    // Validate phone format - must be exactly 10 digits
    if (!/^\d{10}$/.test(formData.phone.replace(/\D/g, ''))) {
      setError('Phone number must be exactly 10 digits');
      return false;
    }
    // Check if phone validation errors exist
    if (phoneError) {
      setError(phoneError);
      return false;
    }
    // Check if phone exists in database
    if (phoneExists) {
      const message = existingTenantName 
        ? `Phone number ${formData.phone.trim()} is already registered to ${existingTenantName}`
        : `Phone number ${formData.phone.trim()} already exists in the database`;
      setError(message);
      return false;
    }
    // Validate occupancy fields
    // For NEW tenants: if room is selected, check-in date is required
    if (!tenant?.id && formData.roomId && !formData.checkInDate) {
      setError('Check-in date is required when selecting a room for a new tenant');
      return false;
    }
    // For EXISTING tenants: require dates only when assigning different rooms
    if (tenant?.id && roomSelectionChanged && formData.roomIds.length > 0 && !formData.checkInDate) {
      setError('Check-in date is required when assigning room(s)');
      return false;
    }
    // If check-in date is set but no room is selected on new tenant, error
    if (!tenant?.id && formData.checkInDate && !formData.roomId) {
      setError('Room is required when setting a check-in date');
      return false;
    }
    if ((!tenant?.id && formData.checkInDate) ||
      (tenant?.id && roomSelectionChanged && formData.roomIds.length > 0)) {
      if (!formData.checkOutDate) {
        setError('Checkout date is required when a check-in date is set');
        return false;
      }
    }
    if (formData.checkInDate && formData.checkOutDate) {
      const checkIn = new Date(formData.checkInDate);
      const checkOut = new Date(formData.checkOutDate);
      if (checkOut <= checkIn) {
        setError('Checkout date must be after check-in date');
        return false;
      }
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!validateForm()) {
      return;
    }

    setLoading(true);
    try {
      // Start with existing file URLs (for edit mode), excluding deleted ones
      // Extract just the filename (blob name) from URLs
      // This ensures old photos are ALWAYS preserved during updates
      let photoUrls: (string | null)[] = [
        tenant?.photoUrl || null,
        tenant?.photo2Url || null,
        tenant?.photo3Url || null,
        tenant?.photo4Url || null,
        tenant?.photo5Url || null,
        tenant?.photo6Url || null,
        tenant?.photo7Url || null,
        tenant?.photo8Url || null,
        tenant?.photo9Url || null,
        tenant?.photo10Url || null,
      ]
        .map((url, idx) => {
          const field = `photo${idx === 0 ? '' : idx + 1}Url`;
          // Keep the existing photo URL unless it was explicitly deleted
          // This guarantees old photos are retained
          if (deletedPhotoFields.has(field)) {
            return null; // Only set to null if user explicitly deleted it
          }
          // Extract just the filename from the URL (everything after the last '/')
          if (url) {
            return url.split('/').pop() || null;
          }
          return null;
        });
      
      console.log('[Tenant Form Submit] Initial photo URLs (with existing preserved):', photoUrls);


      let proofUrls: (string | null)[] = [
        tenant?.proof1Url || null,
        tenant?.proof2Url || null,
        tenant?.proof3Url || null,
        tenant?.proof4Url || null,
        tenant?.proof5Url || null,
        tenant?.proof6Url || null,
        tenant?.proof7Url || null,
        tenant?.proof8Url || null,
        tenant?.proof9Url || null,
        tenant?.proof10Url || null,
      ]
        .map((url, idx) => {
          const field = `proof${idx + 1}Url`;
          // Keep the existing proof URL unless it was explicitly deleted
          // This guarantees old proofs are retained
          if (deletedProofFields.has(field)) {
            return null; // Only set to null if user explicitly deleted it
          }
          // Extract just the filename from the URL (everything after the last '/')
          if (url) {
            return url.split('/').pop() || null;
          }
          return null;
        });
      
      console.log('[Tenant Form Submit] Initial proof URLs (with existing preserved):', proofUrls);

      // Collect files to upload (new photos + replacement photos + new proofs + replacement proofs)
      const filesToUpload = new FormData();
      
      // Add new photos
      photos.forEach((photo) => {
        filesToUpload.append('photos', photo.file);
      });

      // Add replacement photos
      replacementPhotos.forEach((photo) => {
        filesToUpload.append('photos', photo.file);
      });

      // Add new proofs
      proofs.forEach((proof) => {
        filesToUpload.append('proofs', proof.file);
      });

      // Add replacement proofs
      replacementProofs.forEach((proof) => {
        filesToUpload.append('proofs', proof.file);
      });

      // If new/replacement files are provided, upload them
      if (filesToUpload.entries().next().value !== undefined) {
        console.log(`[Tenant ${tenant ? 'Update' : 'Creation'}] Uploading files...`, {
          newPhotoCount: photos.length,
          replacementPhotoCount: replacementPhotos.size,
          newProofCount: proofs.length,
          replacementProofCount: replacementProofs.size,
        });

        try {
          const uploadResponse = await apiService.uploadTenantFiles(filesToUpload, (progress) => {
            setUploadProgress(progress);
          });
          // console.log(`[Tenant ${tenant ? 'Update' : 'Creation'}] Upload response:`, uploadResponse);
          
          if (uploadResponse.data) {
            const uploadedPhotos = uploadResponse.data.photoUrls || [];
            const uploadedProofs = uploadResponse.data.proofUrls || [];
            
            console.log('[Tenant Form Submit] Processing uploaded files:', {
              uploadedPhotos: uploadedPhotos.length,
              uploadedProofs: uploadedProofs.length,
              hasReplacements: replacementPhotos.size > 0,
              hasProofReplacements: replacementProofs.size > 0
            });
            
            // Handle replacement photos - these overwrite at specific positions
            let uploadedPhotoIndex = 0;
            replacementPhotos.forEach((_, field) => {
              // Get the position of the field to replace
              const fieldIndex = parseInt(field.match(/\d+/)?.[0] || '0');
              const position = field === 'photoUrl' ? 0 : fieldIndex - 1;
              
              if (uploadedPhotoIndex < uploadedPhotos.length) {
                // Replace at the correct position
                photoUrls[position] = uploadedPhotos[uploadedPhotoIndex];
                console.log(`[Tenant Form Submit] Replacing photo at position ${position}`);
                uploadedPhotoIndex++;
              }
            });
            
            // Add remaining new photos to first available null slots
            // This preserves existing photos while adding new ones
            while (uploadedPhotoIndex < uploadedPhotos.length) {
              const nullIndex = photoUrls.findIndex((url) => url === null);
              if (nullIndex !== -1) {
                photoUrls[nullIndex] = uploadedPhotos[uploadedPhotoIndex];
                console.log(`[Tenant Form Submit] Adding new photo to position ${nullIndex}`);
                uploadedPhotoIndex++;
              } else {
                console.warn('[Tenant Form Submit] No more empty photo slots available');
                break; // No more null slots available
              }
            }
            
            // Handle replacement proofs - these overwrite at specific positions
            let uploadedProofIndex = 0;
            replacementProofs.forEach((_, field) => {
              // Get the position of the field to replace
              const position = parseInt(field.match(/\d+/)?.[0] || '1') - 1;
              
              if (uploadedProofIndex < uploadedProofs.length) {
                // Replace at the correct position
                proofUrls[position] = uploadedProofs[uploadedProofIndex];
                console.log(`[Tenant Form Submit] Replacing proof at position ${position}`);
                uploadedProofIndex++;
              }
            });
            
            // Add remaining new proofs to first available null slots
            // This preserves existing proofs while adding new ones
            while (uploadedProofIndex < uploadedProofs.length) {
              const nullIndex = proofUrls.findIndex((url) => url === null);
              if (nullIndex !== -1) {
                proofUrls[nullIndex] = uploadedProofs[uploadedProofIndex];
                console.log(`[Tenant Form Submit] Adding new proof to position ${nullIndex}`);
                uploadedProofIndex++;
              } else {
                console.warn('[Tenant Form Submit] No more empty proof slots available');
                break; // No more null slots available
              }
            }
            
            console.log('[Tenant Form Submit] Final photo URLs:', photoUrls);
            console.log('[Tenant Form Submit] Final proof URLs:', proofUrls);
          }
        } catch (uploadErr) {
          let errorMessage = 'File upload failed';
          
          // Handle response error with specific error details
          if (uploadErr && typeof uploadErr === 'object' && 'response' in uploadErr) {
            const axiosErr = uploadErr as any;
            if (axiosErr.response?.data?.error) {
              errorMessage = axiosErr.response.data.error;
            } else if (axiosErr.response?.status === 413) {
              errorMessage = 'File(s) are too large. Maximum 10MB per file.';
            } else if (axiosErr.response?.statusText) {
              errorMessage = axiosErr.response.statusText;
            }
          } else if (uploadErr instanceof Error) {
            errorMessage = uploadErr.message;
          }
          
          setError(`Upload failed: ${errorMessage}`);
          setLoading(false);
          return;
        }
      }

      // Create submit data with all 10 photo and proof URLs
      const submitData: Omit<TenantWithOccupancy, 'id'> & {
        roomRent?: number;
        depositReceived?: number;
      } = {
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        address: formData.address.trim(),
        city: formData.city.trim(),
        roomId: !tenant?.id && formData.roomId ? parseInt(formData.roomId) : undefined,
        roomIds: tenant?.id && roomSelectionChanged
          ? formData.roomIds.map((roomId) => parseInt(roomId, 10)).filter((roomId) => Number.isInteger(roomId) && roomId > 0)
          : undefined,
        roomRent: formData.roomRent && !Number.isNaN(Number(formData.roomRent)) ? Number(formData.roomRent) : undefined,
        depositReceived: formData.advanceAmount && !Number.isNaN(Number(formData.advanceAmount)) ? Number(formData.advanceAmount) : 0,
        checkInDate: formData.checkInDate || undefined,
        checkOutDate: formData.checkOutDate &&
          (!tenant?.id || roomSelectionChanged || formData.checkOutDate !== (tenant?.checkOutDate || ''))
          ? formData.checkOutDate
          : undefined,
        photoUrl: photoUrls[0],
        photo2Url: photoUrls[1],
        photo3Url: photoUrls[2],
        photo4Url: photoUrls[3],
        photo5Url: photoUrls[4],
        photo6Url: photoUrls[5],
        photo7Url: photoUrls[6],
        photo8Url: photoUrls[7],
        photo9Url: photoUrls[8],
        photo10Url: photoUrls[9],
        proof1Url: proofUrls[0],
        proof2Url: proofUrls[1],
        proof3Url: proofUrls[2],
        proof4Url: proofUrls[3],
        proof5Url: proofUrls[4],
        proof6Url: proofUrls[5],
        proof7Url: proofUrls[6],
        proof8Url: proofUrls[7],
        proof9Url: proofUrls[8],
        proof10Url: proofUrls[9],
      };

      // console.log(`[Tenant ${tenant ? 'Update' : 'Creation'}] Submitting data:`, submitData);
      await onSubmit(submitData);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to save tenant';
      setError(errorMsg);
      console.error('[Tenant Form] Error:', err);
    } finally {
      setLoading(false);
      setUploadProgress(0);
    }
  };

  const formContent = (
    <form onSubmit={handleSubmit} className={`tenant-form ${tenant ? 'tenant-form-edit' : 'tenant-form-create'}`}>
      {error && <div className="form-error">{error}</div>}
      {uploadProgress > 0 && uploadProgress < 100 && (
        <div className="upload-progress">
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${uploadProgress}%` }}></div>
          </div>
          <span className="progress-text">
            <span>📸 Uploading photos & proofs...</span>
            <span>{uploadProgress}%</span>
          </span>
        </div>
      )}

      {tenant && (
        <div className="tenant-edit-intro">
          <div className="tenant-edit-avatar" aria-hidden="true">
            {tenant.photoUrl ? (
              <img src={getFileUrl(tenant.photoUrl)} alt="" />
            ) : (
              (tenant.name || 'T').trim().charAt(0).toUpperCase()
            )}
          </div>
          <div className="tenant-edit-intro-copy">
            <span className="tenant-edit-eyebrow">Tenant profile</span>
            <strong>{tenant.name || 'Tenant'}</strong>
            <span>Update contact information, room assignment, and documents.</span>
          </div>
        </div>
      )}
      {!tenant && (
        <div className="tenant-create-intro">
          <span className="tenant-create-icon" aria-hidden="true">+</span>
          <div>
            <span className="tenant-create-eyebrow">NEW TENANT PROFILE</span>
            <strong>Tenant details</strong>
            <span>Add contact information, a room assignment, and supporting documents.</span>
          </div>
        </div>
      )}

      {/* Basic Information */}
      <div className="form-section">
        <div className="tenant-form-section-heading">
          <span className="tenant-form-section-number">01</span>
          <div>
            <h3>Personal information</h3>
            <p>Enter the tenant’s name and contact details.</p>
          </div>
        </div>

        {!tenant && (
          <div className="aadhaar-ocr">
            <div>
              <strong>Fill from Aadhaar card</strong>
              <p className="field-hint">Reads the name and address on this device. Aadhaar numbers are ignored; the image is not saved or uploaded.</p>
            </div>
            <button
              type="button"
              className="btn-secondary aadhaar-ocr-button"
              onClick={() => aadhaarInputRef.current?.click()}
              disabled={loading || isReadingAadhaar}
            >
              {isReadingAadhaar ? 'Reading card...' : 'Browse Aadhaar photo'}
            </button>
            <input
              ref={aadhaarInputRef}
              type="file"
              accept="image/*"
              onChange={(event) => void handleAadhaarImageChange(event)}
              className="file-input"
              disabled={loading || isReadingAadhaar}
            />
            {aadhaarOcrMessage && <p className="aadhaar-ocr-message" role="status">{aadhaarOcrMessage}</p>}
            {aadhaarOcrError && <p className="aadhaar-ocr-error" role="alert">{aadhaarOcrError}</p>}
          </div>
        )}

        <div className="form-row tenant-contact-row">
          <div className="form-group">
            <label htmlFor="name">Name *</label>
            <input
              id="name"
              type="text"
              name="name"
              value={formData.name}
              onChange={handleInputChange}
              placeholder="Enter tenant name"
              disabled={loading || isReadingAadhaar}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="phone">
              Phone Number *
              {isCheckingPhone && (
                <span className="validation-loading" title="Checking database...">
                  ⟳
                </span>
              )}
              {!isCheckingPhone && formData.phone.trim() && !phoneError && (
                <span className="validation-success" title="Phone number is valid and available">
                  ✓
                </span>
              )}
            </label>
            <input
              id="phone"
              type="tel"
              name="phone"
              value={formData.phone}
              onChange={handleInputChange}
              placeholder="Enter phone number (exactly 10 digits)"
              disabled={loading || isReadingAadhaar}
              required
              className={phoneError ? 'input-error' : formData.phone.trim() && !isCheckingPhone && !phoneError ? 'input-success' : ''}
            />
            {phoneError && (
              <div className="validation-error-message">
                ✗ {phoneError}
              </div>
            )}
            {isCheckingPhone && (
              <div className="validation-checking-message">
                Checking phone number...
              </div>
            )}
            {!phoneError && formData.phone.trim() && !isCheckingPhone && (
              <div className="validation-success-message">
                ✓ Phone number is valid and available
              </div>
            )}
          </div>
        </div>

        <div className="form-row tenant-contact-row">
              <div className="form-group city-autocomplete-container" onClick={handleClickOutside}>
                <label htmlFor="city">
                  City *
                  {isSearchingCities && (
                    <span className="validation-loading" title="Searching cities...">
                      ⟳
                    </span>
                  )}
                </label>
                <input
                  id="city"
                  type="text"
                  name="city"
                  value={formData.city}
                  onChange={handleInputChange}
                  onFocus={() => formData.city && setShowCitySuggestions(true)}
                  placeholder="Start typing to search cities..."
                  disabled={loading || isReadingAadhaar}
                  required
                  autoComplete="off"
                />
                {showCitySuggestions && citySuggestions.length > 0 && (
                  <div className="city-suggestions" ref={citySuggestionsRef}>
                    {citySuggestions.map((city, index) => (
                      <div
                        key={index}
                        className="city-suggestion-item"
                        onClick={() => handleSelectCity(city)}
                      >
                        {city}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="address">Address *</label>
                <input
                  id="address"
                  type="text"
                  name="address"
                  value={formData.address}
                  onChange={handleInputChange}
                  placeholder="Enter address"
                  disabled={loading || isReadingAadhaar}
                  required
                />
              </div>
        </div>
      </div>

      {/* Occupancy Fields - Shown for both new and existing tenants */}
      <div className="form-section tenant-stay-section">
        <div className="tenant-form-section-heading">
          <span className="tenant-form-section-number">02</span>
          <div>
            <h3>Room &amp; stay</h3>
            <p>Assign a room and enter the occupancy dates.</p>
          </div>
        </div>
        <>
              <div className="form-group">
                <label htmlFor="roomId">Room {!tenant?.id && '(Optional - leave blank to add tenant without occupancy)'}</label>
                {tenant?.id ? (
                  <>
                    <div className="tenant-room-multi-panel" id="roomId">
                      <div className="tenant-room-multi-header">
                        <span>Available rooms</span>
                        <strong>{formData.roomIds.length} selected</strong>
                      </div>
                      <div className="tenant-room-multi-list">
                        {vacantRooms.map((room) => {
                        let ageInfo = '';
                        if (room.daysVacant !== null && room.daysVacant !== undefined) {
                          const days = room.daysVacant;
                          if (days === 0) {
                            ageInfo = ' | Age: New';
                          } else if (days < 30) {
                            ageInfo = ` | Age: ${days}d`;
                          } else {
                            const months = Math.floor(days / 30);
                            const remainingDays = days % 30;
                            ageInfo = remainingDays > 0
                              ? ` | Age: ${months}m ${remainingDays}d`
                              : ` | Age: ${months}m`;
                          }
                        } else if (room.vacancyStatus === 'Never Occupied') {
                          ageInfo = ' | Age: New/Never Occupied';
                        } else if (room.vacancyStatus === 'Currently Occupied') {
                          ageInfo = ' | Status: Currently Occupied (Current Assignment)';
                        }

                        const tooltipText = room.lastTenantName
                          ? `Last tenant: ${room.lastTenantName} (${room.lastTenantPhone || 'N/A'}) | Checked out: ${room.lastCheckOutDate || 'N/A'} | Vacant for ${room.daysVacant || 0} days | Status: ${room.vacancyStatus}`
                          : 'This room has never been occupied';
                        return (
                          <label
                            key={room.id}
                            className={`tenant-room-multi-option ${formData.roomIds.includes(String(room.id)) ? 'selected' : ''}`}
                            title={tooltipText}
                          >
                            <input
                              type="checkbox"
                              checked={formData.roomIds.includes(String(room.id))}
                              onChange={(event) => handleRoomCheckboxChange(String(room.id), event.target.checked)}
                              disabled={loading || isLoadingRooms}
                            />
                            <span className="tenant-room-option-content">
                              <span className="tenant-room-option-main">
                                <strong>Room {room.number}</strong>
                                <span>₹{room.rent} / month</span>
                              </span>
                              <span className="tenant-room-option-meta">
                                <span className="tenant-room-option-beds">{room.beds} bed{room.beds !== 1 ? 's' : ''}</span>
                                {ageInfo && (
                                  <span className="tenant-room-option-status">
                                    {ageInfo.replace(/^ \| /, '')}
                                  </span>
                                )}
                              </span>
                            </span>
                          </label>
                        );
                        })}
                      </div>
                    </div>
                    <p className="field-hint">Choose one or more rooms for this tenant.</p>
                  </>
                ) : (
                  <select
                    id="roomId"
                    name="roomId"
                    className="tenant-room-single-select"
                    value={formData.roomId}
                    onChange={handleSelectChange}
                    disabled={loading || isLoadingRooms || vacantRooms.length === 0}
                  >
                    <option value="">
                      {isLoadingRooms ? 'Loading rooms...' : vacantRooms.length === 0 ? 'No vacant rooms available' : 'Select a room (Optional)'}
                    </option>
                    {vacantRooms.map((room) => {
                      let ageInfo = '';
                      if (room.daysVacant !== null && room.daysVacant !== undefined) {
                        const days = room.daysVacant;
                        if (days === 0) {
                          ageInfo = ' | Age: New';
                        } else if (days < 30) {
                          ageInfo = ` | Age: ${days}d`;
                        } else {
                          const months = Math.floor(days / 30);
                          const remainingDays = days % 30;
                          ageInfo = remainingDays > 0
                            ? ` | Age: ${months}m ${remainingDays}d`
                            : ` | Age: ${months}m`;
                        }
                      } else if (room.vacancyStatus === 'Never Occupied') {
                        ageInfo = ' | Age: New/Never Occupied';
                      } else if (room.vacancyStatus === 'Currently Occupied') {
                        ageInfo = ' | Status: Currently Occupied (Current Assignment)';
                      }

                      const tooltipText = room.lastTenantName
                        ? `Last tenant: ${room.lastTenantName} (${room.lastTenantPhone || 'N/A'}) | Checked out: ${room.lastCheckOutDate || 'N/A'} | Vacant for ${room.daysVacant || 0} days | Status: ${room.vacancyStatus}`
                        : 'This room has never been occupied';
                      return (
                        <option key={room.id} value={room.id} title={tooltipText}>
                          Room {room.number} - ₹{room.rent} ({room.beds} bed{room.beds !== 1 ? 's' : ''}){ageInfo}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              {((tenant?.id && formData.roomIds.length > 0) || (!tenant?.id && formData.roomId)) && (
                <>
                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="roomRent">Room Rent</label>
                      <input
                        id="roomRent"
                        type="number"
                        min="0"
                        step="0.01"
                        name="roomRent"
                        value={formData.roomRent}
                        onChange={handleInputChange}
                        disabled={loading}
                        placeholder="0.00"
                      />
                    </div>

                    <div className="form-group">
                      <label htmlFor="advanceAmount">Advance / Deposit</label>
                      <input
                        id="advanceAmount"
                        type="number"
                        min="0"
                        step="0.01"
                        name="advanceAmount"
                        value={formData.advanceAmount}
                        onChange={handleInputChange}
                        disabled={loading}
                        placeholder="0.00"
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="checkInDate">Check-in Date {!tenant?.id && '*'}</label>
                    <input
                      id="checkInDate"
                      type="date"
                      name="checkInDate"
                      value={formData.checkInDate}
                      onChange={handleInputChange}
                      disabled={loading}
                      required={!tenant?.id}
                    />
                    {tenant?.id && <p className="field-hint">Required when assigning selected room(s) to this tenant.</p>}
                  </div>
                </>
              )}

              <div className="form-group">
                <label htmlFor="checkOutDate">Check-out Date</label>
                <input
                  id="checkOutDate"
                  type="date"
                  name="checkOutDate"
                  value={formData.checkOutDate}
                  onChange={handleInputChange}
                  disabled={loading}
                  min={formData.checkInDate || undefined}
                  required={Boolean(
                    (!tenant?.id && formData.roomId) ||
                    (tenant?.id && roomSelectionChanged && formData.roomIds.length > 0)
                  )}
                />
                <p className="field-hint">
                  {tenant?.id
                    ? roomSelectionChanged && formData.roomIds.length > 0
                      ? 'A checkout date is required when assigning room(s).'
                      : 'Leave unchanged to keep the current occupancy dates.'
                    : 'Defaults to 9 months from today for new tenants.'}
                </p>
        </div>
        </>
      </div>

          {/* Photo Upload Section */}
          <div className="form-section">
            <div className="section-header">
              <div className="tenant-form-section-heading">
                <span className="tenant-form-section-number">03</span>
                <div>
                  <h3>Tenant photos</h3>
                  <p>{tenant ? 'Review existing photos or add and replace images.' : 'Add clear photos to the tenant profile.'}</p>
                </div>
              </div>
              <span className="count-badge">{photos.length + replacementPhotos.size + (existingPhotos.length - deletedPhotoFields.size)} / {MAX_PHOTOS}</span>
            </div>

            {/* Display Existing Photos */}
            {existingPhotos.length > 0 && (
              <div className="edit-media-section">
                <h4>Current Photos</h4>
                <div className="edit-media-grid">
                  {existingPhotos
                    .filter((photo) => !deletedPhotoFields.has(photo.field))
                    .map((photo) => (
                      <div key={photo.field} className="edit-media-item">
                        {replacementPhotos.has(photo.field) ? (
                          <>
                            <img
                              src={replacementPhotos.get(photo.field)?.preview}
                              alt={`Replacement ${photo.field}`}
                              className="edit-media-thumbnail replacement-preview"
                            />
                            <div className="replacement-badge">New</div>
                          </>
                        ) : (
                          <img
                            src={getFileUrl(photo.url)}
                            alt={photo.field}
                            className="edit-media-thumbnail"
                          />
                        )}
                        <div className="edit-media-actions">
                          {replacementPhotos.has(photo.field) ? (
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => cancelReplacePhoto(photo.field)}
                              disabled={loading}
                              title="Cancel replacement"
                            >
                              ✕ Cancel
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn-info"
                                onClick={() => startReplacingPhoto(photo.field)}
                                disabled={loading}
                                title="Replace photo"
                              >
                                🔄 Replace
                              </button>
                              <button
                                type="button"
                                className="btn-danger"
                                onClick={() => removeExistingPhoto(photo.field)}
                                disabled={loading}
                                title="Delete photo"
                              >
                                🗑️ Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
            
            <div className="file-upload-area">
              <div
                className="upload-placeholder"
                onClick={() => photoInputRef.current?.click()}
                role="button"
                tabIndex={0}
              >
                <div className="upload-icon">📸</div>
                <p>Click to {tenant && photos.length === 0 ? 'add or update' : 'upload'} photos (up to {MAX_PHOTOS})</p>
                <span className="upload-hint">PNG, JPG, GIF up to 10MB each</span>
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotosChange}
                className="file-input"
                disabled={loading || (photos.length + replacementPhotos.size + (existingPhotos.length - deletedPhotoFields.size)) >= MAX_PHOTOS}
                multiple
              />
            </div>

            {photos.length > 0 && (
              <div className="file-gallery">
                <h4>New Photos to Add</h4>
                {photos.map((photo, index) => (
                  <div key={index} className="gallery-item">
                    <img src={photo.preview} alt={`Photo ${index + 1}`} />
                    <div className="file-name" title={photo.name}>{photo.name}</div>
                    <button
                      type="button"
                      className="btn-remove-file"
                      onClick={() => removePhoto(index)}
                      disabled={loading}
                      title="Remove photo"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Hidden input for photo replacement */}
            <input
              ref={replacePhotoInputRef}
              type="file"
              accept="image/*"
              onChange={handleReplacePhotoChange}
              className="file-input"
              hidden
            />
          </div>

          {/* Proof Upload Section */}
          <div className="form-section">
            <div className="section-header">
              <div className="tenant-form-section-heading">
                <span className="tenant-form-section-number">04</span>
                <div>
                  <h3>Proof documents</h3>
                  <p>{tenant ? 'Review existing documents or add and replace proofs.' : 'Add identity or supporting proof documents.'}</p>
                </div>
              </div>
              <span className="count-badge">{proofs.length + replacementProofs.size + (existingProofs.length - deletedProofFields.size)} / {MAX_PROOFS}</span>
            </div>

            {/* Display Existing Proofs */}
            {existingProofs.length > 0 && (
              <div className="edit-media-section">
                <h4>Current Proofs</h4>
                <div className="edit-media-grid">
                  {existingProofs
                    .filter((proof) => !deletedProofFields.has(proof.field))
                    .map((proof) => (
                      <div key={proof.field} className="edit-media-item">
                        {replacementProofs.has(proof.field) ? (
                          <>
                            <img
                              src={replacementProofs.get(proof.field)?.preview}
                              alt={`Replacement ${proof.field}`}
                              className="edit-media-thumbnail replacement-preview"
                            />
                            <div className="replacement-badge">New</div>
                          </>
                        ) : (
                          <img
                            src={getFileUrl(proof.url)}
                            alt={proof.field}
                            className="edit-media-thumbnail"
                          />
                        )}
                        <div className="edit-media-actions">
                          {replacementProofs.has(proof.field) ? (
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => cancelReplaceProof(proof.field)}
                              disabled={loading}
                              title="Cancel replacement"
                            >
                              ✕ Cancel
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn-info"
                                onClick={() => startReplacingProof(proof.field)}
                                disabled={loading}
                                title="Replace proof"
                              >
                                🔄 Replace
                              </button>
                              <button
                                type="button"
                                className="btn-danger"
                                onClick={() => removeExistingProof(proof.field)}
                                disabled={loading}
                                title="Delete proof"
                              >
                                🗑️ Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div className="file-upload-area">
              <div
                className="upload-placeholder"
                onClick={() => proofInputRef.current?.click()}
                role="button"
                tabIndex={0}
              >
                <div className="upload-icon">📄</div>
                <p>Click to {tenant && proofs.length === 0 ? 'add or update' : 'upload'} proof documents (up to {MAX_PROOFS})</p>
                <span className="upload-hint">PNG, JPG, GIF up to 10MB each</span>
              </div>
              <input
                ref={proofInputRef}
                type="file"
                accept="image/*"
                onChange={handleProofsChange}
                className="file-input"
                disabled={loading || (proofs.length + replacementProofs.size + (existingProofs.length - deletedProofFields.size)) >= MAX_PROOFS}
                multiple
              />
            </div>

            {proofs.length > 0 && (
              <div className="file-gallery">
                <h4>New Proofs to Add</h4>
                {proofs.map((proof, index) => (
                  <div key={index} className="gallery-item">
                    <img src={proof.preview} alt={`Proof ${index + 1}`} />
                    <div className="file-name" title={proof.name}>{proof.name}</div>
                    <button
                      type="button"
                      className="btn-remove-file"
                      onClick={() => removeProof(index)}
                      disabled={loading}
                      title="Remove proof"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Hidden input for proof replacement */}
            <input
              ref={replaceProofInputRef}
              type="file"
              accept="image/*"
              onChange={handleReplaceProofChange}
              className="file-input"
              hidden
            />
          </div>

          {/* Form Actions */}
          <div className="form-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={onCancel}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={loading}
            >
              {loading
                ? `Saving... ${uploadProgress > 0 ? uploadProgress + '%' : ''}`
                : tenant
                ? 'Update Tenant'
                : 'Create Tenant'}
            </button>
          </div>
        </form>
  );

  // Render form in card mode or as modal
  if (cardMode) {
    return formContent;
  }

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-content modal-large" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{tenant ? 'Edit Tenant' : 'Add New Tenant'}</h2>
          <button className="btn-close" onClick={onCancel} disabled={loading}>
            ✕
          </button>
        </div>
        {formContent}
      </div>
    </div>
  );
}
