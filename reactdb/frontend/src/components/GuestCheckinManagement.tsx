import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { apiService, getGuestCheckinFileUrl } from '../api';
import { useAuth } from './AuthContext';
import LoadingSpinner from './LoadingSpinner';
import SearchableDropdown from './SearchableDropdown';
import './ManagementStyles.css';

interface CameraCaptureProps {
  label?: string;
  onCapture: (file: File) => void;
  onCancel: () => void;
}

function CameraCapture({ label = 'photo', onCapture, onCancel }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camError, setCamError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const startCamera = async () => {
      try {
        const preferredConstraints: MediaStreamConstraints = {
          video: { facingMode: { ideal: 'environment' } }
        };
        const mediaStream = await navigator.mediaDevices.getUserMedia(preferredConstraints);
        if (cancelled) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }
        setStream(mediaStream);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch {
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({ video: true });
          if (cancelled) {
            fallbackStream.getTracks().forEach((t) => t.stop());
            return;
          }
          setStream(fallbackStream);
          if (videoRef.current) {
            videoRef.current.srcObject = fallbackStream;
          }
        } catch {
          setCamError('Camera access denied or unavailable');
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [stream]);

  const handleCapture = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], `${label}-${Date.now()}.jpg`, { type: 'image/jpeg' });
          stream?.getTracks().forEach((t) => t.stop());
          onCapture(file);
        }
      },
      'image/jpeg',
      0.9
    );
  };

  const handleCancel = () => {
    stream?.getTracks().forEach((t) => t.stop());
    onCancel();
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', borderRadius: 8, padding: '1rem', maxWidth: '90vw', width: 520 }}>
        <h4 style={{ marginTop: 0, textTransform: 'capitalize' }}>Capture {label}</h4>
        {camError ? (
          <p style={{ color: 'red' }}>{camError}</p>
        ) : (
          <video ref={videoRef} autoPlay playsInline style={{ width: '100%', borderRadius: 4, background: '#000' }} />
        )}
        <canvas ref={canvasRef} style={{ display: 'none' }} />
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCancel}>Cancel</button>
          {!camError && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleCapture}>Capture</button>
          )}
        </div>
      </div>
    </div>
  );
}

interface DailyStatus {
  id: number;
  date: string;
}

type GuestCheckinFileField =
  | 'proof'
  | 'proof2'
  | 'proof3'
  | 'proof4'
  | 'proof5'
  | 'proof6'
  | 'proof7'
  | 'proof8'
  | 'proof9'
  | 'proof10'
  | 'photo'
  | 'photo2'
  | 'photo3'
  | 'photo4'
  | 'photo5'
  | 'photo6'
  | 'photo7'
  | 'photo8'
  | 'photo9'
  | 'photo10';

interface GuestCheckIn {
  id: number;
  dailyStatusId: number;
  statusDate?: string;
  guestName: string;
  phoneNumber?: string;
  purpose?: string;
  visitingRoomNo?: string;
  rentAmount?: number;
  depositAmount?: number;
  checkInTime: string;
  checkOutTime?: string;
  proofUrl?: string;
  proof2Url?: string;
  proof3Url?: string;
  proof4Url?: string;
  proof5Url?: string;
  proof6Url?: string;
  proof7Url?: string;
  proof8Url?: string;
  proof9Url?: string;
  proof10Url?: string;
  photoUrl?: string;
  photo2Url?: string;
  photo3Url?: string;
  photo4Url?: string;
  photo5Url?: string;
  photo6Url?: string;
  photo7Url?: string;
  photo8Url?: string;
  photo9Url?: string;
  photo10Url?: string;
}

interface GuestCheckinSummary {
  totalGuests: number;
  activeGuests: number;
  checkedOutGuests: number;
  totalRent: number;
  totalDeposit: number;
}

interface GuestHistoryEntry {
  id: number;
  guestName: string;
  phoneNumber?: string;
  visitingRoomNo?: string;
  purpose?: string;
  depositAmount?: number;
  checkInTime: string;
}

interface Room {
  id: number;
  number: string;
  rent: number;
  beds: number;
}

interface GuestAutocompleteSuggestion {
  id: string;
  label: string;
  detail?: string;
  guestName: string;
  phoneNumber: string;
}

interface GuestAutocompleteInputProps {
  id: string;
  value: string;
  placeholder: string;
  suggestions: GuestAutocompleteSuggestion[];
  onChange: (value: string) => void;
  onSelect: (suggestion: GuestAutocompleteSuggestion) => void;
  inputClassName?: string;
  inputMode?: 'text' | 'numeric' | 'tel' | 'search' | 'email' | 'url' | 'decimal' | 'none';
  maxLength?: number;
  required?: boolean;
}

function GuestAutocompleteInput({
  id,
  value,
  placeholder,
  suggestions,
  onChange,
  onSelect,
  inputClassName,
  inputMode,
  maxLength,
  required = false
}: GuestAutocompleteInputProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const filteredSuggestions = suggestions
    .filter((suggestion) => {
      const query = value.trim().toLocaleLowerCase();
      return !query
        || suggestion.label.toLocaleLowerCase().includes(query)
        || (suggestion.detail || '').toLocaleLowerCase().includes(query);
    })
    .slice(0, 8);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  const selectSuggestion = (suggestion: GuestAutocompleteSuggestion) => {
    onSelect(suggestion);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  return (
    <div className="guest-checkin-autocomplete" ref={wrapperRef}>
      <input
        id={id}
        type="text"
        className={`guest-checkin-autocomplete-input${inputClassName ? ` ${inputClassName}` : ''}`}
        value={value}
        placeholder={placeholder}
        inputMode={inputMode}
        maxLength={maxLength}
        required={required}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen && filteredSuggestions.length > 0}
        aria-controls={`${id}-suggestions`}
        aria-activedescendant={activeIndex >= 0 ? `${id}-suggestion-${activeIndex}` : undefined}
        onFocus={() => {
          setIsOpen(true);
          setActiveIndex(-1);
        }}
        onBlur={() => setIsOpen(false)}
        onChange={(event) => {
          onChange(event.target.value);
          setIsOpen(true);
          setActiveIndex(-1);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && filteredSuggestions.length > 0) {
            event.preventDefault();
            setIsOpen(true);
            setActiveIndex((current) => Math.min(current + 1, filteredSuggestions.length - 1));
          } else if (event.key === 'ArrowUp' && filteredSuggestions.length > 0) {
            event.preventDefault();
            setActiveIndex((current) => Math.max(current - 1, 0));
          } else if (event.key === 'Enter' && isOpen && activeIndex >= 0) {
            event.preventDefault();
            selectSuggestion(filteredSuggestions[activeIndex]);
          } else if (event.key === 'Escape') {
            setIsOpen(false);
            setActiveIndex(-1);
          }
        }}
      />
      {isOpen && filteredSuggestions.length > 0 && (
        <div id={`${id}-suggestions`} className="guest-checkin-autocomplete-list" role="listbox">
          {filteredSuggestions.map((suggestion, index) => (
            <button
              id={`${id}-suggestion-${index}`}
              key={suggestion.id}
              type="button"
              className={`guest-checkin-autocomplete-option${activeIndex === index ? ' active' : ''}`}
              role="option"
              aria-selected={activeIndex === index}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => selectSuggestion(suggestion)}
            >
              <span>{suggestion.label}</span>
              {suggestion.detail && <small>{suggestion.detail}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const guestCheckinStatusesCacheKey = 'guest-checkin-management:statuses';
const guestCheckinRoomsCacheKey = 'guest-checkin-management:rooms';
const guestCheckinHistoryCacheKey = 'guest-checkin-management:history';
const guestCheckinEntriesCachePrefix = 'guest-checkin-management:entries';
const GUEST_CHECKIN_PAGE_SIZE = 5;

const mergeGuestHistory = (
  ...entries: Array<GuestHistoryEntry[]>
): GuestHistoryEntry[] => {
  const uniqueGuests = new Map<number, GuestHistoryEntry>();
  entries.flat().forEach((guest) => uniqueGuests.set(guest.id, guest));
  return Array.from(uniqueGuests.values()).sort(
    (left, right) => new Date(right.checkInTime).getTime() - new Date(left.checkInTime).getTime()
  );
};

const normalizeGuestRoomNumber = (value: string | null | undefined): string =>
  String(value || '')
    .trim()
    .replace(/^room\s+/i, '')
    .replace(/\s+\d+\/\d+\s*$/, '')
    .trim()
    .toLowerCase();

const getDateInputValue = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getGuestCheckinCacheKey = (mode: 'daily' | 'weekly' | 'monthly' | 'yearly', date: string): string =>
  `${guestCheckinEntriesCachePrefix}:${mode}:${date}`;

const readGuestCheckinCache = <T,>(key: string): T | null => {
  try {
    const value = window.sessionStorage.getItem(key);
    return value ? JSON.parse(value) as T : null;
  } catch {
    return null;
  }
};

const writeGuestCheckinCache = (key: string, value: unknown): void => {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore unavailable or full browser storage.
  }
};

interface GuestFileUploadSectionProps {
  guest: GuestCheckIn;
  uploading: boolean;
  uploadProgress: number;
  onUpload: (guest: GuestCheckIn, files: Partial<Record<GuestCheckinFileField, File | null>>) => void;
}

const guestCheckinFileSlots: Array<{ key: GuestCheckinFileField; label: string; type: 'proof' | 'photo' }> = [
  { key: 'proof', label: 'Proof 1', type: 'proof' },
  { key: 'proof2', label: 'Proof 2', type: 'proof' },
  { key: 'proof3', label: 'Proof 3', type: 'proof' },
  { key: 'proof4', label: 'Proof 4', type: 'proof' },
  { key: 'proof5', label: 'Proof 5', type: 'proof' },
  { key: 'proof6', label: 'Proof 6', type: 'proof' },
  { key: 'proof7', label: 'Proof 7', type: 'proof' },
  { key: 'proof8', label: 'Proof 8', type: 'proof' },
  { key: 'proof9', label: 'Proof 9', type: 'proof' },
  { key: 'proof10', label: 'Proof 10', type: 'proof' },
  { key: 'photo', label: 'Photo 1', type: 'photo' },
  { key: 'photo2', label: 'Photo 2', type: 'photo' },
  { key: 'photo3', label: 'Photo 3', type: 'photo' },
  { key: 'photo4', label: 'Photo 4', type: 'photo' },
  { key: 'photo5', label: 'Photo 5', type: 'photo' },
  { key: 'photo6', label: 'Photo 6', type: 'photo' },
  { key: 'photo7', label: 'Photo 7', type: 'photo' },
  { key: 'photo8', label: 'Photo 8', type: 'photo' },
  { key: 'photo9', label: 'Photo 9', type: 'photo' },
  { key: 'photo10', label: 'Photo 10', type: 'photo' }
];

const getGuestFileUploadTimestamp = (filePath: string | undefined): number | null => {
  if (!filePath) return null;
  const fileName = filePath.split(/[?#]/, 1)[0].split('/').pop() || '';
  const timestamp = fileName.match(/-(\d{13})-\d+(?:\.[^.]+)?$/)?.[1];
  return timestamp ? Number(timestamp) : null;
};

const formatGuestFileUploadTime = (timestamp: number): string =>
  new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });

function GuestFileUploadSection({ guest, uploading, uploadProgress, onUpload }: GuestFileUploadSectionProps) {
  const [selectedFiles, setSelectedFiles] = useState<Partial<Record<GuestCheckinFileField, File | null>>>({});
  const [camera, setCamera] = useState<GuestCheckinFileField | null>(null);
  const [selectedPreview, setSelectedPreview] = useState<string | null>(null);

  const availablePreviewFiles = guestCheckinFileSlots.filter((slot) => {
    const previewValue = guest[`${slot.key}Url` as keyof GuestCheckIn] as string | undefined;
    return Boolean(previewValue);
  });
  const proofFiles = availablePreviewFiles.filter((slot) => slot.type === 'proof');
  const proofFilesWithUploadTime = proofFiles
    .map((slot, index) => ({
      slot,
      index,
      timestamp: getGuestFileUploadTimestamp(
        guest[`${slot.key}Url` as keyof GuestCheckIn] as string | undefined
      )
    }));
  const previewFiles = [
    ...proofFilesWithUploadTime.filter((file) => file.timestamp !== null)
      .sort((left, right) => (left.timestamp ?? 0) - (right.timestamp ?? 0))
      .map((file) => file.slot),
    ...proofFilesWithUploadTime.filter((file) => file.timestamp === null)
      .sort((left, right) => left.index - right.index)
      .map((file) => file.slot),
    ...availablePreviewFiles.filter((slot) => slot.type === 'photo')
  ];

  const hasFiles = Object.values(selectedFiles).some(Boolean);

  const updateSelectedFile = (field: GuestCheckinFileField, file: File | null) => {
    setSelectedFiles((prev) => ({ ...prev, [field]: file }));
  };

  return (
    <div className="guest-documents-section">
      {camera && (
        <CameraCapture
          label={camera}
          onCapture={(file) => {
            updateSelectedFile(camera, file);
            setCamera(null);
          }}
          onCancel={() => setCamera(null)}
        />
      )}
      {selectedPreview && (
        <div
          className="guest-document-preview-overlay"
          onClick={() => setSelectedPreview(null)}
        >
          <div
            className="guest-document-preview-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="guest-document-preview-close"
              onClick={() => setSelectedPreview(null)}
              aria-label="Close document preview"
            >
              ×
            </button>
            <img
              src={selectedPreview}
              alt="Guest document preview"
              className="guest-document-preview-image"
              onError={(event) => {
                event.currentTarget.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
                  '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="400"><rect width="500" height="400" fill="#f1f5f9"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="24" fill="#64748b" font-family="Arial">Image unavailable</text></svg>'
                );
              }}
            />
          </div>
        </div>
      )}
      <div className="guest-documents-header">
        <div className="guest-documents-heading">
          <span className="guest-documents-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" /><path d="M14 3.75v4h4M8.5 13h7M8.5 16.5h7" /></svg>
          </span>
          <div>
            <h4>Guest documents</h4>
            <p>View existing files or add new photos securely.</p>
          </div>
        </div>
        <span className="guest-documents-count">{previewFiles.length} saved</span>
      </div>
      {previewFiles.length > 0 ? (
      <div className="guest-document-preview-grid">
        {previewFiles.map((slot) => {
          const previewUrl = guest[`${slot.key}Url` as keyof GuestCheckIn] as string | undefined;
          if (!previewUrl) return null;
          const resolvedPreviewUrl = getGuestCheckinFileUrl(previewUrl);
          const isProofSlot = slot.type === 'proof';
          const uploadTimestamp = getGuestFileUploadTimestamp(previewUrl);
          const uploadDate = uploadTimestamp !== null ? new Date(uploadTimestamp) : null;
          return (
            <button
              key={slot.key}
              type="button"
              onClick={() => setSelectedPreview(resolvedPreviewUrl)}
              className={`guest-document-preview-card${isProofSlot ? ' proof' : ''}`}
              aria-label={`Preview ${slot.label}`}
            >
              <img
                src={resolvedPreviewUrl}
                alt={slot.label}
                loading="lazy"
                decoding="async"
                className="guest-document-thumbnail"
                onError={(e) => { (e.target as HTMLImageElement).src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56"><rect width="56" height="56" fill="#f1f5f9"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="9" fill="#64748b" font-family="Arial">Image</text></svg>'); }}
              />
              <span className="guest-document-label">{slot.label}</span>
              {uploadDate && Number.isFinite(uploadDate.getTime()) && (
                <time
                  className="guest-document-upload-time"
                  dateTime={uploadDate.toISOString()}
                  title={`Uploaded ${uploadDate.toLocaleString()}`}
                >
                  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="6" />
                    <path d="M8 4.5V8l2.25 1.5" />
                  </svg>
                  {formatGuestFileUploadTime(uploadDate.getTime())}
                </time>
              )}
            </button>
          );
        })}
      </div>
      ) : (
        <p className="guest-documents-empty">No documents uploaded yet. Add a photo below to keep guest records complete.</p>
      )}
      <div className="guest-document-upload-grid">
        {guestCheckinFileSlots.map((slot) => {
          const existingUrl = guest[`${slot.key}Url` as keyof GuestCheckIn] as string | undefined;
          const selected = selectedFiles[slot.key] ?? null;
          const isProofSlot = slot.type === 'proof';
          return (
            <div
              key={slot.key}
              className={`guest-document-upload-card${isProofSlot ? ' proof' : ''}${existingUrl ? ' has-existing-file' : ''}`}
            >
              <label className="guest-document-upload-label">
                {existingUrl ? `Replace ${slot.label}` : `Upload ${slot.label}`}
              </label>
              <div className="guest-document-upload-controls">
                <input
                  type="file"
                  accept="image/*"
                  className="guest-document-file-input"
                  aria-label={`${existingUrl ? 'Replace' : 'Upload'} ${slot.label}`}
                  onChange={(e) => updateSelectedFile(slot.key, e.target.files?.[0] ?? null)}
                />
                <button
                  type="button"
                  className="guest-document-camera-button"
                  onClick={() => setCamera(slot.key)}
                >
                  <span aria-hidden="true">⌖</span> Camera
                </button>
              </div>
              {selected && <span className="guest-document-selected-file">{selected.name}</span>}
            </div>
          );
        })}
        {hasFiles && (
          <>
            <button
              type="button"
              className="guest-document-upload-button"
              disabled={uploading}
              onClick={() => {
                onUpload(guest, selectedFiles);
                setSelectedFiles({});
              }}
            >
              {uploading ? 'Uploading documents…' : `Upload ${Object.values(selectedFiles).filter(Boolean).length} ${Object.values(selectedFiles).filter(Boolean).length === 1 ? 'file' : 'files'}`}
            </button>
            {uploading && (
              <div className="guest-document-upload-progress">
                <div className="guest-document-progress-track">
                  <div
                    className="guest-document-progress-fill"
                    style={{
                      width: `${Math.max(0, Math.min(100, uploadProgress))}%`,
                    }}
                  />
                </div>
                <div className="guest-document-progress-label">
                  Uploading {Math.max(0, Math.min(100, uploadProgress))}%
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

interface GuestCheckinRoomSelectionRequest {
  roomNumber: string;
  requestId: number;
}

interface GuestCheckinManagementProps {
  roomSelectionRequest?: GuestCheckinRoomSelectionRequest | null;
  onRoomSelectionRequestHandled?: (requestId: number) => void;
}

export default function GuestCheckinManagement({
  roomSelectionRequest,
  onRoomSelectionRequestHandled
}: GuestCheckinManagementProps = {}) {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');

  const getFirstDayOfMonthForDate = (value: Date): string => {
    const date = new Date(value.getFullYear(), value.getMonth(), 1);
    return getDateInputValue(date);
  };

  const initialDate = `${new Date().getFullYear()}-01-01`;
  const [statuses, setStatuses] = useState<DailyStatus[]>(() => readGuestCheckinCache<DailyStatus[]>(guestCheckinStatusesCacheKey) || []);
  const [rooms, setRooms] = useState<Room[]>(() => readGuestCheckinCache<Room[]>(guestCheckinRoomsCacheKey) || []);
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('yearly');
  const [showAddGuestForm, setShowAddGuestForm] = useState(false);
  const [guestCheckins, setGuestCheckins] = useState<GuestCheckIn[]>(() =>
    readGuestCheckinCache<GuestCheckIn[]>(getGuestCheckinCacheKey('yearly', initialDate)) || []
  );
  const [guestCheckinSummary, setGuestCheckinSummary] = useState<GuestCheckinSummary>({
    totalGuests: 0,
    activeGuests: 0,
    checkedOutGuests: 0,
    totalRent: 0,
    totalDeposit: 0
  });
  const [hasMoreGuestCheckins, setHasMoreGuestCheckins] = useState(false);
  const [nextGuestCheckinOffset, setNextGuestCheckinOffset] = useState(0);
  const [loadingMoreGuestCheckins, setLoadingMoreGuestCheckins] = useState(false);
  const [visibleGuestCount, setVisibleGuestCount] = useState(GUEST_CHECKIN_PAGE_SIZE);
  const loadMoreGuestsRef = useRef<HTMLDivElement>(null);
  const consolidatedRequestIdRef = useRef(0);
  const loadingMoreGuestCheckinsRef = useRef(false);
  const [previousGuestHistory, setPreviousGuestHistory] = useState<GuestHistoryEntry[]>(() =>
    readGuestCheckinCache<GuestHistoryEntry[]>(guestCheckinHistoryCacheKey)
      || readGuestCheckinCache<GuestCheckIn[]>(getGuestCheckinCacheKey('yearly', initialDate))
      || []
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [checkoutDates, setCheckoutDates] = useState<Record<number, string>>({});
  const [phoneFilter, setPhoneFilter] = useState('');
  const [roomFilter, setRoomFilter] = useState('');
  const [guestSearchResults, setGuestSearchResults] = useState<{
    query: string;
    guests: GuestCheckIn[];
  } | null>(null);
  const [guestSearchLoading, setGuestSearchLoading] = useState(false);
  const [collapsedGuestIds, setCollapsedGuestIds] = useState<Record<number, boolean>>({});
  const [checkedOutGroupCollapsed, setCheckedOutGroupCollapsed] = useState(true);
  const [guestCardTabs, setGuestCardTabs] = useState<Record<number, 'overview' | 'documents'>>({});
  const [phoneValidationTriggered, setPhoneValidationTriggered] = useState(false);
  const [stayMeterNow, setStayMeterNow] = useState(() => Date.now());

  const [formData, setFormData] = useState({
    guestName: '',
    phoneNumber: '',
    purpose: '',
    visitingRoomNo: '',
    rentAmount: '',
    depositAmount: '0.01',
    checkInDate: getDateInputValue(new Date())
  });

  const [formFiles, setFormFiles] = useState<{ proof: File | null; photo: File | null }>({
    proof: null,
    photo: null
  });
  const [formCamera, setFormCamera] = useState<'proof' | 'photo' | null>(null);
  const [uploadingFiles, setUploadingFiles] = useState<Record<number, boolean>>({});
  const [uploadProgressByGuest, setUploadProgressByGuest] = useState<Record<number, number>>({});
  const [createUploadProgress, setCreateUploadProgress] = useState(0);
  const [editingGuest, setEditingGuest] = useState<GuestCheckIn | null>(null);
  const [editFormData, setEditFormData] = useState<{
    guestName: string;
    phoneNumber: string;
    purpose: string;
    visitingRoomNo: string;
    rentAmount: string;
    depositAmount: string;
    checkInDate: string;
    checkOutDate: string;
  } | null>(null);

  const phoneRegex = /^\d{10}$/;

  const normalizePhoneDigits = (value: string): string => {
    const digits = value.replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('0')) {
      return digits.slice(1);
    }
    if (digits.length === 12 && digits.startsWith('91')) {
      return digits.slice(2);
    }
    if (digits.length > 10) {
      return digits.slice(-10);
    }
    return digits;
  };

  const phoneValidationMessage = useMemo(() => {
    if (!phoneValidationTriggered) return '';
    if (!formData.phoneNumber) return 'Phone number is required';
    if (!/^\d+$/.test(formData.phoneNumber)) return 'Phone number must contain digits only';
    if (formData.phoneNumber.length < 10) return `Phone number must be 10 digits (${formData.phoneNumber.length}/10)`;
    if (formData.phoneNumber.length > 10) return 'Phone number must be exactly 10 digits';
    return '';
  }, [formData.phoneNumber, phoneValidationTriggered]);

  const guestNameValidationMessage = useMemo(() => {
    if (!formData.guestName) return '';
    if (formData.guestName.trim().length < 2) return 'Guest name must be at least 2 characters';
    return '';
  }, [formData.guestName]);

  const purposeValidationMessage = useMemo(() => {
    if (!formData.purpose) return '';
    if (formData.purpose.trim().length < 3) return 'Purpose must be at least 3 characters';
    return '';
  }, [formData.purpose]);

  const roomValidationMessage = useMemo(() => {
    if (!formData.visitingRoomNo) return '';
    const exists = rooms.some(room => room.number === formData.visitingRoomNo);
    if (!exists) return 'Select a valid room from the dropdown';
    return '';
  }, [formData.visitingRoomNo, rooms]);

  const rentValidationMessage = useMemo(() => {
    if (formData.rentAmount === '') return '';
    const value = parseFloat(formData.rentAmount);
    if (isNaN(value)) return 'Rent amount must be a valid number';
    if (value < 0) return 'Rent amount cannot be negative';
    return '';
  }, [formData.rentAmount]);

  const depositValidationMessage = useMemo(() => {
    if (formData.depositAmount === '') return '';
    const value = parseFloat(formData.depositAmount);
    if (isNaN(value)) return 'Deposit amount must be a valid number';
    if (value < 0) return 'Deposit amount cannot be negative';
    return '';
  }, [formData.depositAmount]);

  const isGuestNameValid = formData.guestName.trim().length >= 2;
  const isPurposeValid = formData.purpose.trim().length >= 3;
  const isRoomValid = formData.visitingRoomNo !== '' && rooms.some(room => room.number === formData.visitingRoomNo);
  const isRentValid = formData.rentAmount !== '' && !isNaN(parseFloat(formData.rentAmount)) && parseFloat(formData.rentAmount) >= 0;
  const isDepositValid = formData.depositAmount !== '' && !isNaN(parseFloat(formData.depositAmount)) && parseFloat(formData.depositAmount) >= 0;
  const isFormValid = isGuestNameValid && isPurposeValid && isRoomValid && isRentValid && isDepositValid;

  const getErrorMessage = (err: unknown, fallback: string): string => {
    if (err && typeof err === 'object' && 'response' in err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 404) {
        return 'Guest check-in API is not available (404). Please verify backend routes and restart the server.';
      }
    }

    if (err instanceof Error) {
      return err.message;
    }

    return fallback;
  };

  const parseDateOnly = (value: string | Date): Date => {
    if (value instanceof Date) {
      return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }

    if (typeof value === 'string') {
      const isoMatch = value.match(/^\d{4}-\d{2}-\d{2}/);
      if (isoMatch) {
        const [year, month, day] = isoMatch[0].split('-').map(Number);
        return new Date(year, month - 1, day);
      }
    }

    return new Date(value);
  };

  const getWeekRangeForDate = (value: string | Date) => {
    const baseDate = parseDateOnly(value);
    const weekStart = new Date(baseDate);
    const day = baseDate.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    weekStart.setDate(baseDate.getDate() + mondayOffset);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);

    weekStart.setHours(0, 0, 0, 0);
    weekEnd.setHours(23, 59, 59, 999);

    return { weekStart, weekEnd };
  };

  const selectedStatus = useMemo(() => {
    if (!selectedDate) return null;
    return statuses.find(s => parseDateOnly(s.date).getTime() === parseDateOnly(selectedDate).getTime()) || null;
  }, [selectedDate, statuses]);
  const selectedStatusId = viewMode === 'daily' ? selectedStatus?.id ?? null : null;

  const consolidatedStats = useMemo(() => {
    if (viewMode !== 'daily') {
      return guestCheckinSummary;
    }

    const totalGuests = guestCheckins.length;
    const checkedOutGuests = guestCheckins.filter(g => Boolean(g.checkOutTime)).length;
    const activeGuests = totalGuests - checkedOutGuests;
    const totalRent = guestCheckins.reduce((sum, g) => sum + (g.rentAmount || 0), 0);
    const totalDeposit = guestCheckins.reduce((sum, g) => sum + (g.depositAmount || 0), 0);
    return { totalGuests, checkedOutGuests, activeGuests, totalRent, totalDeposit };
  }, [guestCheckinSummary, guestCheckins, viewMode]);

  const guestHistorySource = useMemo(() => {
    return mergeGuestHistory(previousGuestHistory, guestCheckins);
  }, [previousGuestHistory, guestCheckins]);

  const guestSearchOptions = useMemo(() => {
    const seen = new Map<string, string>();

    guestHistorySource.forEach((guest) => {
      const normalizedPhone = normalizePhoneDigits(guest.phoneNumber || '');
      if (normalizedPhone && !seen.has(normalizedPhone)) {
        seen.set(normalizedPhone, guest.guestName);
      }

      const guestName = guest.guestName?.trim();
      if (guestName && !seen.has(`name:${guestName.toLowerCase()}`)) {
        seen.set(`name:${guestName.toLowerCase()}`, guestName);
      }

      const purpose = guest.purpose?.trim();
      if (purpose && !seen.has(`purpose:${purpose.toLowerCase()}`)) {
        seen.set(`purpose:${purpose.toLowerCase()}`, purpose);
      }

      const roomNumber = guest.visitingRoomNo?.trim();
      if (roomNumber && !seen.has(`room:${roomNumber.toLowerCase()}`)) {
        seen.set(`room:${roomNumber.toLowerCase()}`, roomNumber);
      }
    });

    return Array.from(seen.entries())
      .map(([key, value]) => ({ key, value }))
      .sort((left, right) => left.value.localeCompare(right.value));
  }, [guestHistorySource]);

  const guestNameSuggestions = useMemo(() => {
    const names = new Map<string, { name: string; phoneNumber: string }>();
    guestHistorySource.forEach((guest) => {
      const name = guest.guestName?.trim();
      if (!name) return;
      const phoneNumber = normalizePhoneDigits(guest.phoneNumber || '');
      const key = `${name.toLocaleLowerCase()}|${phoneNumber}`;
      if (!names.has(key)) {
        names.set(key, { name, phoneNumber });
      }
    });
    return Array.from(names.values()).sort((left, right) => left.name.localeCompare(right.name));
  }, [guestHistorySource]);

  const guestPhoneSuggestions = useMemo(() => {
    const phones = new Map<string, string>();
    guestHistorySource.forEach((guest) => {
      const phoneNumber = normalizePhoneDigits(guest.phoneNumber || '');
      if (phoneNumber && !phones.has(phoneNumber)) {
        phones.set(phoneNumber, guest.guestName?.trim() || '');
      }
    });
    return Array.from(phones.entries()).map(([phoneNumber, guestName]) => ({ phoneNumber, guestName }));
  }, [guestHistorySource]);

  const applyPreviousEntrySuggestion = (
    field: 'guestName' | 'phoneNumber' | 'depositAmount' | 'purpose',
    value: string
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;

    if (field === 'guestName' || field === 'phoneNumber') {
      const normalizedName = trimmed.toLocaleLowerCase().replace(/\s+/g, ' ');
      const normalizedPhone = normalizePhoneDigits(trimmed);
      if (field === 'phoneNumber' && !normalizedPhone) return;
      const matches = guestHistorySource.filter((guest) =>
        field === 'guestName'
          ? (guest.guestName || '').trim().toLocaleLowerCase().replace(/\s+/g, ' ') === normalizedName
          : normalizePhoneDigits(guest.phoneNumber || '') === normalizedPhone
      );
      const uniqueMatches = new Map<string, GuestHistoryEntry>();
      matches.forEach((guest) => {
        const phoneNumber = normalizePhoneDigits(guest.phoneNumber || '');
        const guestName = (guest.guestName || '').trim().toLocaleLowerCase();
        const identity = phoneNumber ? `phone:${phoneNumber}` : `name:${guestName}`;
        if (!uniqueMatches.has(identity)) {
          uniqueMatches.set(identity, guest);
        }
      });

      if (uniqueMatches.size !== 1) return;

      const match = Array.from(uniqueMatches.values())[0];
      setFormData((prev) => ({
        ...prev,
        guestName: match.guestName?.trim() || prev.guestName,
        phoneNumber: normalizePhoneDigits(match.phoneNumber || '') || prev.phoneNumber
      }));
      return;
    }

    const match = guestHistorySource.find((guest) => {
      const purpose = (guest.purpose || '').trim().toLowerCase();
      const depositAmount = guest.depositAmount != null ? String(guest.depositAmount).trim() : '';
      const normalizedValue = trimmed.toLowerCase();
      const normalizedDepositInput = trimmed.replace(/[^\d.]/g, '');

      return (
        (field === 'depositAmount' && depositAmount.includes(normalizedDepositInput))
        || (field === 'purpose' && purpose.includes(normalizedValue))
      );
    });

    if (!match) return;

    setFormData((prev) => ({
      ...prev,
      depositAmount: field === 'depositAmount'
        ? String(match.depositAmount ?? prev.depositAmount)
        : prev.depositAmount || String(match.depositAmount ?? '') || prev.depositAmount,
      purpose: field === 'purpose' ? trimmed : prev.purpose || match.purpose || prev.purpose
    }));
  };

  const filteredGuestCheckins = useMemo(() => {
    const trimmedFilter = phoneFilter.trim().toLowerCase();
    const trimmedRoomFilter = normalizeGuestRoomNumber(roomFilter);
    let roomFiltered = guestCheckins;

    if (trimmedRoomFilter) {
      roomFiltered = roomFiltered.filter((guest) =>
        normalizeGuestRoomNumber(guest.visitingRoomNo) === trimmedRoomFilter
      );
    }

    if (!trimmedFilter) {
      return roomFiltered;
    }

    const phoneFiltered = guestSearchResults?.query.toLowerCase() === trimmedFilter
      ? guestSearchResults.guests
      : [];

    if (!trimmedRoomFilter) {
      return phoneFiltered;
    }

    return phoneFiltered.filter((guest) =>
      normalizeGuestRoomNumber(guest.visitingRoomNo) === trimmedRoomFilter
    );
  }, [guestCheckins, guestSearchResults, phoneFilter, roomFilter]);

  const orderedGuestCheckins = useMemo(
    () => [...filteredGuestCheckins].sort(
      (left, right) =>
        new Date(right.checkInTime).getTime() - new Date(left.checkInTime).getTime()
        || right.id - left.id
    ),
    [filteredGuestCheckins]
  );

  const activeGuestCheckins = useMemo(
    () => orderedGuestCheckins.filter((guest) => !guest.checkOutTime),
    [orderedGuestCheckins]
  );

  const checkedOutGuestCheckins = useMemo(
    () => orderedGuestCheckins.filter((guest) => Boolean(guest.checkOutTime)),
    [orderedGuestCheckins]
  );

  const visibleGuestCheckins = useMemo(
    () => orderedGuestCheckins.slice(0, visibleGuestCount),
    [orderedGuestCheckins, visibleGuestCount]
  );
  const visibleActiveGuestCheckins = visibleGuestCheckins.filter((guest) => !guest.checkOutTime);
  const visibleCheckedOutGuestCheckins = visibleGuestCheckins.filter((guest) => Boolean(guest.checkOutTime));

  useEffect(() => {
    setVisibleGuestCount(GUEST_CHECKIN_PAGE_SIZE);
  }, [viewMode, selectedDate, phoneFilter, roomFilter]);

  const fetchStatuses = async () => {
    try {
      const response = await apiService.getDailyStatuses();
      const rows = Array.isArray(response.data) ? response.data : [];
      const ordered = [...rows].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setStatuses(ordered);
      writeGuestCheckinCache(guestCheckinStatusesCacheKey, ordered);
    } catch (err) {
      if (statuses.length === 0) {
        setError(getErrorMessage(err, 'Failed to load daily statuses'));
      }
    }
  };

  const fetchRooms = async () => {
    try {
      const response = await apiService.getRooms();
      const roomRows = Array.isArray(response.data) ? response.data : [];
      setRooms(roomRows);
      writeGuestCheckinCache(guestCheckinRoomsCacheKey, roomRows);
    } catch (err) {
      if (rooms.length === 0) {
        setError(getErrorMessage(err, 'Failed to load rooms'));
      }
    }
  };

  const fetchGuestCheckins = async (statusId: number | null) => {
    const requestId = ++consolidatedRequestIdRef.current;
    loadingMoreGuestCheckinsRef.current = false;
    setLoadingMoreGuestCheckins(false);
    setHasMoreGuestCheckins(false);
    if (!statusId) {
      setGuestCheckins([]);
      setGuestCheckinSummary({ totalGuests: 0, activeGuests: 0, checkedOutGuests: 0, totalRent: 0, totalDeposit: 0 });
      setHasMoreGuestCheckins(false);
      setNextGuestCheckinOffset(0);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setHasMoreGuestCheckins(false);
      setNextGuestCheckinOffset(0);
      setError(null);
      const response = await apiService.getDailyGuestCheckins(statusId);
      if (requestId !== consolidatedRequestIdRef.current) {
        return;
      }
      const rows = Array.isArray(response.data) ? response.data : [];
      setGuestCheckins(rows);
      setVisibleGuestCount(GUEST_CHECKIN_PAGE_SIZE);
      writeGuestCheckinCache(getGuestCheckinCacheKey('daily', selectedDate), rows);

      setPreviousGuestHistory((previous) => {
        return mergeGuestHistory(previous, rows);
      });
    } catch (err) {
      if (requestId === consolidatedRequestIdRef.current) {
        setError(getErrorMessage(err, 'Failed to load guest check-ins'));
      }
    } finally {
      if (requestId === consolidatedRequestIdRef.current) {
        setLoading(false);
      }
    }
  };

  const fetchConsolidatedGuestCheckins = async (mode: 'weekly' | 'monthly' | 'yearly', offset = 0) => {
    if (offset > 0 && loadingMoreGuestCheckinsRef.current) {
      return;
    }

    const requestId = offset === 0
      ? ++consolidatedRequestIdRef.current
      : consolidatedRequestIdRef.current;
    if (!selectedDate) {
      setGuestCheckins([]);
      setGuestCheckinSummary({ totalGuests: 0, activeGuests: 0, checkedOutGuests: 0, totalRent: 0, totalDeposit: 0 });
      setHasMoreGuestCheckins(false);
      setNextGuestCheckinOffset(0);
      loadingMoreGuestCheckinsRef.current = false;
      setLoading(false);
      setLoadingMoreGuestCheckins(false);
      return;
    }

    const baseDate = parseDateOnly(selectedDate);
    let start: Date;
    let end: Date;

    if (mode === 'weekly') {
      const weekRange = getWeekRangeForDate(baseDate);
      start = weekRange.weekStart;
      end = weekRange.weekEnd;
    } else if (mode === 'yearly') {
      start = new Date(baseDate.getFullYear(), 0, 1);
      end = new Date(baseDate.getFullYear(), 11, 31, 23, 59, 59, 999);
    } else {
      start = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
      end = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0, 23, 59, 59, 999);
    }

    try {
      if (offset === 0) {
        setLoading(true);
        loadingMoreGuestCheckinsRef.current = false;
        setLoadingMoreGuestCheckins(false);
        setGuestCheckinSummary({ totalGuests: 0, activeGuests: 0, checkedOutGuests: 0, totalRent: 0, totalDeposit: 0 });
        setHasMoreGuestCheckins(false);
        setNextGuestCheckinOffset(0);
        setVisibleGuestCount(GUEST_CHECKIN_PAGE_SIZE);
      } else {
        loadingMoreGuestCheckinsRef.current = true;
        setLoadingMoreGuestCheckins(true);
      }
      setError(null);

      const response = await apiService.getConsolidatedGuestCheckins(
        getDateInputValue(start),
        getDateInputValue(end),
        offset,
        GUEST_CHECKIN_PAGE_SIZE
      );
      if (requestId !== consolidatedRequestIdRef.current) {
        return;
      }
      const rows: GuestCheckIn[] = Array.isArray(response.data.entries) ? response.data.entries : [];
      const summaryData = response.data.summary || {};
      const summary: GuestCheckinSummary = {
        totalGuests: Number(summaryData.totalGuests) || 0,
        activeGuests: Number(summaryData.activeGuests) || 0,
        checkedOutGuests: Number(summaryData.checkedOutGuests) || 0,
        totalRent: Number(summaryData.totalRent) || 0,
        totalDeposit: Number(summaryData.totalDeposit) || 0
      };
      const merged = offset === 0
        ? rows
        : [...guestCheckins, ...rows]
          .filter((guest, index, entries) => entries.findIndex((entry) => entry.id === guest.id) === index)
          .sort((left, right) =>
            new Date(right.checkInTime).getTime() - new Date(left.checkInTime).getTime()
            || right.id - left.id
          );
      setGuestCheckins(merged);
      setGuestCheckinSummary(summary);
      setNextGuestCheckinOffset(offset + rows.length);
      setHasMoreGuestCheckins(
        rows.length === GUEST_CHECKIN_PAGE_SIZE && offset + rows.length < summary.totalGuests
      );
      if (offset > 0) {
        setVisibleGuestCount((current) => current + rows.length);
      }
      setPreviousGuestHistory((previous) => mergeGuestHistory(previous, merged));
      writeGuestCheckinCache(getGuestCheckinCacheKey(mode, selectedDate), merged);
    } catch (err) {
      if (requestId === consolidatedRequestIdRef.current) {
        setError(getErrorMessage(err, `Failed to load ${mode} consolidated guest check-ins`));
      }
    } finally {
      if (requestId === consolidatedRequestIdRef.current) {
        if (offset === 0) {
          setLoading(false);
        } else {
          loadingMoreGuestCheckinsRef.current = false;
          setLoadingMoreGuestCheckins(false);
        }
      }
    }
  };

  const loadMoreGuestCheckins = () => {
    if (loading || loadingMoreGuestCheckinsRef.current || loadingMoreGuestCheckins || guestSearchLoading || error) {
      return;
    }

    if (visibleGuestCount < orderedGuestCheckins.length) {
      setVisibleGuestCount((current) =>
        Math.min(current + GUEST_CHECKIN_PAGE_SIZE, orderedGuestCheckins.length)
      );
      return;
    }

    if (hasMoreGuestCheckins && viewMode !== 'daily' && !phoneFilter.trim()) {
      fetchConsolidatedGuestCheckins(viewMode, nextGuestCheckinOffset);
    }
  };

  useEffect(() => {
    const target = loadMoreGuestsRef.current;
    const hasLocalEntries = visibleGuestCount < orderedGuestCheckins.length;
    const canFetchAnotherPage = hasMoreGuestCheckins && viewMode !== 'daily' && !phoneFilter.trim();
    if (
      !target
      || (!hasLocalEntries && !canFetchAnotherPage)
      || loading
      || loadingMoreGuestCheckinsRef.current
      || loadingMoreGuestCheckins
      || guestSearchLoading
      || error
    ) {
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        loadMoreGuestCheckins();
      }
    }, { rootMargin: '0px 0px 200px 0px' });

    observer.observe(target);
    return () => observer.disconnect();
  }, [
    error,
    guestSearchLoading,
    hasMoreGuestCheckins,
    loading,
    loadingMoreGuestCheckins,
    nextGuestCheckinOffset,
    guestCheckins,
    orderedGuestCheckins.length,
    phoneFilter,
    selectedDate,
    viewMode,
    visibleGuestCount
  ]);

  useEffect(() => {
    fetchStatuses();
    fetchRooms();
  }, []);

  useEffect(() => {
    if (!roomSelectionRequest) {
      return;
    }

    const normalizedRoom = String(roomSelectionRequest.roomNumber || '').trim();
    if (!normalizedRoom) {
      onRoomSelectionRequestHandled?.(roomSelectionRequest.requestId);
      return;
    }

    setPhoneFilter('');
    setRoomFilter(normalizedRoom);
    setViewMode('yearly');
    setSelectedDate(`${new Date().getFullYear()}-01-01`);
    setCheckedOutGroupCollapsed(false);
    onRoomSelectionRequestHandled?.(roomSelectionRequest.requestId);
  }, [roomSelectionRequest, onRoomSelectionRequestHandled]);

  useEffect(() => {
    let cancelled = false;

    const fetchGuestHistory = async () => {
      try {
        const response = await apiService.getGuestCheckinHistory();
        const rows: GuestHistoryEntry[] = Array.isArray(response.data) ? response.data : [];
        if (cancelled) return;

        setPreviousGuestHistory((previous) => mergeGuestHistory(previous, rows));
        writeGuestCheckinCache(guestCheckinHistoryCacheKey, rows);
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to load guest history'));
        }
      }
    };

    fetchGuestHistory();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const query = phoneFilter.trim();
    if (!query) {
      setGuestSearchResults(null);
      setGuestSearchLoading(false);
      return;
    }

    let cancelled = false;
    setGuestSearchLoading(true);
    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await apiService.searchGuestCheckins(query);
        const guests: GuestCheckIn[] = Array.isArray(response.data) ? response.data : [];
        if (!cancelled) {
          setGuestSearchResults({ query: query.toLowerCase(), guests });
        }
      } catch (err) {
        if (!cancelled) {
          setGuestSearchResults({ query: query.toLowerCase(), guests: [] });
          setError(getErrorMessage(err, 'Failed to search guest check-ins'));
        }
      } finally {
        if (!cancelled) {
          setGuestSearchLoading(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [phoneFilter]);

  useEffect(() => {
    const today = new Date();
    const todayValue = getDateInputValue(today);
    const firstOfMonth = getFirstDayOfMonthForDate(today);
    const firstOfYear = `${today.getFullYear()}-01-01`;

    if (viewMode === 'daily') {
      setSelectedDate((prev) => prev || todayValue);
      setFormData((prev) => ({ ...prev, checkInDate: prev.checkInDate || todayValue }));
    } else if (viewMode === 'weekly') {
      setSelectedDate((prev) => prev || todayValue);
    } else if (viewMode === 'monthly') {
      setSelectedDate((prev) => prev || firstOfMonth);
    } else if (viewMode === 'yearly') {
      setSelectedDate((prev) => prev || firstOfYear);
    }
  }, [viewMode]);

  useEffect(() => {
    if (selectedDate) {
      const cachedEntries = readGuestCheckinCache<GuestCheckIn[]>(getGuestCheckinCacheKey(viewMode, selectedDate));
      if (cachedEntries) {
        setGuestCheckins(cachedEntries);
        setPreviousGuestHistory((previous) => mergeGuestHistory(previous, cachedEntries));
      }
    }

    if (viewMode === 'daily') {
      consolidatedRequestIdRef.current += 1;
      loadingMoreGuestCheckinsRef.current = false;
      setLoadingMoreGuestCheckins(false);
      if (!selectedDate) {
        setGuestCheckins([]);
        setGuestCheckinSummary({ totalGuests: 0, activeGuests: 0, checkedOutGuests: 0, totalRent: 0, totalDeposit: 0 });
        setHasMoreGuestCheckins(false);
        setLoading(false);
        return;
      }

      if (!selectedStatusId) {
        setGuestCheckins([]);
        setGuestCheckinSummary({ totalGuests: 0, activeGuests: 0, checkedOutGuests: 0, totalRent: 0, totalDeposit: 0 });
        setHasMoreGuestCheckins(false);
        setLoading(false);
        setError(null);
        return;
      }

      fetchGuestCheckins(selectedStatusId);
      return;
    }

    if (!selectedDate) {
      setGuestCheckins([]);
      setGuestCheckinSummary({ totalGuests: 0, activeGuests: 0, checkedOutGuests: 0, totalRent: 0, totalDeposit: 0 });
      return;
    }

    fetchConsolidatedGuestCheckins(viewMode);
  }, [selectedDate, viewMode, selectedStatusId]);

  useEffect(() => {
    setCollapsedGuestIds((prev) => {
      const next: Record<number, boolean> = {};
      guestCheckins.forEach((guest) => {
        next[guest.id] = prev[guest.id] ?? true;
      });
      return next;
    });
  }, [guestCheckins]);

  const handleCreateCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneValidationTriggered(true);

    if (!formData.checkInDate) {
      setError('Check-in date is required');
      return;
    }

    if (viewMode !== 'daily') {
      setError('Switch to Daily view to add new guest check-ins');
      return;
    }

    if (!formData.guestName.trim()) {
      setError('Guest name is required');
      return;
    }

    if (!formData.phoneNumber.trim()) {
      setError('Phone number is required');
      return;
    }

    if (!phoneRegex.test(formData.phoneNumber.trim())) {
      setError('Phone number must be exactly 10 digits');
      return;
    }

    if (!formData.purpose.trim()) {
      setError('Purpose is required');
      return;
    }

    if (!formData.rentAmount || isNaN(parseFloat(formData.rentAmount)) || parseFloat(formData.rentAmount) < 0) {
      setError('Valid rent amount is required');
      return;
    }

    if (!formData.depositAmount || isNaN(parseFloat(formData.depositAmount)) || parseFloat(formData.depositAmount) < 0) {
      setError('Valid deposit amount is required');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      // Find or auto-create a DailyStatus for the chosen check-in date
      let statusId: number;
      const existingStatus = statuses.find(
        s => parseDateOnly(s.date).getTime() === parseDateOnly(formData.checkInDate).getTime()
      );
      if (existingStatus) {
        statusId = existingStatus.id;
      } else {
        const newStatus = await apiService.createDailyStatus({ date: formData.checkInDate });
        statusId = newStatus.data.id;
        await fetchStatuses();
      }

      const created = await apiService.createDailyGuestCheckin(statusId, {
        guestName: formData.guestName.trim(),
        phoneNumber: formData.phoneNumber.trim(),
        purpose: formData.purpose.trim(),
        visitingRoomNo: formData.visitingRoomNo.trim() || undefined,
        rentAmount: parseFloat(formData.rentAmount),
        depositAmount: parseFloat(formData.depositAmount),
        checkInTime: buildCheckInTimestamp(formData.checkInDate)
      });

      // Upload proof/photo files if provided
      const initialFormFiles: Array<{ field: GuestCheckinFileField; file: File }> = [];
      if (formFiles.proof) initialFormFiles.push({ field: 'proof', file: formFiles.proof });
      if (formFiles.photo) initialFormFiles.push({ field: 'photo', file: formFiles.photo });
      let initialUploadError: string | null = null;

      if (initialFormFiles.length > 0 && created.data?.id) {
        setCreateUploadProgress(0);
        try {
          await uploadGuestFilesInParallel(
            statusId,
            created.data.id,
            initialFormFiles,
            setCreateUploadProgress
          );
        } catch (uploadErr) {
          initialUploadError = getErrorMessage(uploadErr, 'Document upload failed');
          console.error('File upload failed after check-in creation:', uploadErr);
        }
      }

      setFormData({
        guestName: '',
        phoneNumber: '',
        purpose: '',
        visitingRoomNo: '',
        rentAmount: '',
        depositAmount: '0.01',
        checkInDate: getDateInputValue(new Date())
      });
      setFormFiles({ proof: null, photo: null });
      setPhoneValidationTriggered(false);
      setCreateUploadProgress(0);
      setSuccess('Guest check-in recorded successfully');
      await fetchGuestCheckins(statusId);
      await refreshGuestSearchResults();
      if (initialUploadError) {
        setError(`Guest check-in was recorded, but document upload failed: ${initialUploadError}. You can retry from the Documents tab.`);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create guest check-in'));
    } finally {
      setSaving(false);
    }
  };

  const formatDateForInput = (value: string | Date): string => {
    const date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const buildCheckInTimestamp = (dateValue?: string, fallbackDate?: Date): string => {
    const baseDate = fallbackDate ?? new Date();
    const dateOnly = parseDateOnly(dateValue || baseDate);

    if (isNaN(dateOnly.getTime())) {
      return baseDate.toISOString();
    }

    const accurateDate = new Date(
      dateOnly.getFullYear(),
      dateOnly.getMonth(),
      dateOnly.getDate(),
      baseDate.getHours(),
      baseDate.getMinutes(),
      baseDate.getSeconds(),
      baseDate.getMilliseconds()
    );

    return accurateDate.toISOString();
  };

  const getSelectedCheckoutDate = (guest: GuestCheckIn): string => {
    if (checkoutDates[guest.id]) {
      return checkoutDates[guest.id];
    }

    const selectedCalendarDate = parseDateOnly(selectedDate);
    const checkInDate = parseDateOnly(guest.checkInTime);
    const today = parseDateOnly(new Date());
    if (selectedCalendarDate >= checkInDate && selectedCalendarDate <= today) {
      return selectedDate;
    }

    return formatDateForInput(today);
  };

  const calculateStayDays = (checkInTime: string, checkoutDate: string): number => {
    return calculateStayDaysUntil(
      checkInTime,
      new Date(buildCheckoutDateTimeIso(checkoutDate)).getTime()
    );
  };

  const calculateStayDaysUntil = (checkInTime: string, endTime: number): number => {
    const checkInTimestamp = new Date(checkInTime).getTime();
    if (!Number.isFinite(checkInTimestamp) || !Number.isFinite(endTime) || endTime < checkInTimestamp) {
      return 0;
    }

    const elapsedTime = endTime - checkInTimestamp;
    if (elapsedTime === 0) {
      return 0;
    }

    return Math.max(1, Math.floor(elapsedTime / (1000 * 60 * 60 * 24)));
  };

  const getGuestStayDays = (guest: GuestCheckIn): number => {
    const checkInTimestamp = new Date(guest.checkInTime).getTime();
    const endTime = guest.checkOutTime ? new Date(guest.checkOutTime).getTime() : stayMeterNow;
    if (!Number.isFinite(checkInTimestamp) || !Number.isFinite(endTime) || endTime < checkInTimestamp) {
      return 0;
    }

    return Math.max(1, calculateStayDaysUntil(guest.checkInTime, endTime));
  };

  const calculateRentForDays = (baseDailyRent: number, stayDays: number): number => {
    if (!baseDailyRent || baseDailyRent < 0) {
      return 0;
    }

    if (stayDays <= 0) {
      return 0;
    }

    return Math.round(baseDailyRent * stayDays * 100) / 100;
  };

  const buildCheckoutDateTimeIso = (checkoutDate: string): string => {
    const date = parseDateOnly(checkoutDate);
    const today = parseDateOnly(new Date());
    if (date.getTime() === today.getTime()) {
      return new Date().toISOString();
    }

    date.setHours(23, 59, 59, 999);
    return date.toISOString();
  };

  const refreshGuestSearchResults = async () => {
    const query = phoneFilter.trim();
    if (!query) return;

    try {
      const response = await apiService.searchGuestCheckins(query);
      const guests: GuestCheckIn[] = Array.isArray(response.data) ? response.data : [];
      setGuestSearchResults({ query: query.toLowerCase(), guests });
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to refresh guest search results'));
    }
  };

  const refreshCurrentView = async (fallbackStatusId?: number) => {
    if (viewMode === 'daily') {
      await fetchGuestCheckins(selectedStatus?.id ?? fallbackStatusId ?? null);
    } else {
      await fetchConsolidatedGuestCheckins(viewMode);
    }

    await refreshGuestSearchResults();
  };

  useEffect(() => {
    const intervalId = window.setInterval(() => setStayMeterNow(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const handleCheckout = async (guest: GuestCheckIn) => {
    if (!guest.dailyStatusId) {
      setError('Missing daily status for this guest check-in');
      return;
    }

    const selectedCheckoutDate = getSelectedCheckoutDate(guest);
    const stayDays = calculateStayDays(guest.checkInTime, selectedCheckoutDate);

    if (!selectedCheckoutDate) {
      setError('Please select a checkout date');
      return;
    }

    if (stayDays <= 0) {
      setError('Checkout date cannot be earlier than check-in date');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      await apiService.updateDailyGuestCheckin(guest.dailyStatusId, guest.id, {
        checkOutTime: buildCheckoutDateTimeIso(selectedCheckoutDate)
      });

      setSuccess('Guest checked out successfully');
      setCheckoutDates(prev => {
        const next = { ...prev };
        delete next[guest.id];
        return next;
      });
      await refreshCurrentView(guest.dailyStatusId);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to check out guest'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (guest: GuestCheckIn) => {
    if (!isAdmin) {
      setError('Only admin can delete guest check-ins');
      return;
    }

    if (!guest.dailyStatusId) {
      setError('Missing daily status for this guest check-in');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      await apiService.deleteDailyGuestCheckin(guest.dailyStatusId, guest.id);

      setSuccess('Guest check-in deleted successfully');
      await refreshCurrentView(guest.dailyStatusId);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete guest check-in'));
    } finally {
      setSaving(false);
    }
  };

  const handleRoomChange = (roomNumber: string) => {
    const matchedRoom = rooms.find(room => room.number === roomNumber);
    setFormData(prev => ({
      ...prev,
      visitingRoomNo: roomNumber,
      rentAmount: matchedRoom ? String(matchedRoom.rent ?? 0) : prev.rentAmount
    }));
  };

  const handlePhoneChange = (value: string) => {
    const digitsOnly = normalizePhoneDigits(value);
    setFormData(prev => ({ ...prev, phoneNumber: digitsOnly }));
    if (phoneValidationTriggered) {
      setPhoneValidationTriggered(false);
    }
  };

  const uploadGuestFilesInParallel = async (
    statusId: number,
    guestId: number,
    files: Array<{ field: GuestCheckinFileField; file: File }>,
    onProgress: (progress: number) => void
  ) => {
    if (files.length === 0) {
      onProgress(0);
      return;
    }

    const formData = new FormData();
    files.forEach(({ field, file }) => formData.append(field, file));
    onProgress(0);
    await apiService.uploadGuestCheckinFiles(statusId, guestId, formData, onProgress);
  };

  const handleUploadFiles = async (guest: GuestCheckIn, files: Partial<Record<GuestCheckinFileField, File | null>>) => {
    const selectedFiles = Object.entries(files)
      .filter(([, file]) => Boolean(file))
      .map(([field, file]) => ({ field: field as GuestCheckinFileField, file: file as File }));

    if (selectedFiles.length === 0) return;

    setUploadingFiles(prev => ({ ...prev, [guest.id]: true }));
    setUploadProgressByGuest(prev => ({ ...prev, [guest.id]: 0 }));
    setError(null);
    setSuccess(null);
    try {
      await uploadGuestFilesInParallel(
        guest.dailyStatusId,
        guest.id,
        selectedFiles,
        (progress) => {
          setUploadProgressByGuest(prev => ({ ...prev, [guest.id]: progress }));
        }
      );
      setSuccess('Files uploaded successfully');
      await refreshCurrentView(guest.dailyStatusId);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to upload files'));
    } finally {
      setUploadingFiles(prev => ({ ...prev, [guest.id]: false }));
      setUploadProgressByGuest(prev => ({ ...prev, [guest.id]: 0 }));
    }
  };

  const toggleGuestCard = (guestId: number) => {
    setCollapsedGuestIds(prev => ({
      ...prev,
      [guestId]: !prev[guestId]
    }));
  };

  const startEditGuest = (guest: GuestCheckIn) => {
    setEditingGuest(guest);
    setEditFormData({
      guestName: guest.guestName,
      phoneNumber: guest.phoneNumber || '',
      purpose: guest.purpose || '',
      visitingRoomNo: (guest.visitingRoomNo || '').trim(),
      rentAmount: String(guest.rentAmount ?? ''),
      depositAmount: String(guest.depositAmount ?? ''),
      checkInDate: formatDateForInput(guest.checkInTime),
      checkOutDate: guest.checkOutTime ? formatDateForInput(guest.checkOutTime) : ''
    });
    setCollapsedGuestIds(prev => ({ ...prev, [guest.id]: false }));
  };

  const cancelEditGuest = () => {
    setEditingGuest(null);
    setEditFormData(null);
  };

  const handleUpdateCheckin = async (guest: GuestCheckIn) => {
    if (!editFormData) return;

    const normalizedPhone = normalizePhoneDigits(editFormData.phoneNumber);
    if (!phoneRegex.test(normalizedPhone)) {
      setError('Phone number must be exactly 10 digits');
      return;
    }

    const parsedRent = parseFloat(editFormData.rentAmount);
    const parsedDeposit = parseFloat(editFormData.depositAmount);
    if (isNaN(parsedRent) || parsedRent < 0) {
      setError('Valid rent amount is required');
      return;
    }
    if (isNaN(parsedDeposit) || parsedDeposit < 0) {
      setError('Valid deposit amount is required');
      return;
    }
    if (
      editFormData.checkOutDate &&
      parseDateOnly(editFormData.checkOutDate) < parseDateOnly(editFormData.checkInDate)
    ) {
      setError('Check-out date cannot be earlier than check-in date');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      await apiService.updateDailyGuestCheckin(guest.dailyStatusId, guest.id, {
        guestName: editFormData.guestName.trim(),
        phoneNumber: normalizedPhone,
        purpose: editFormData.purpose.trim(),
        visitingRoomNo: editFormData.visitingRoomNo.trim() || undefined,
        rentAmount: parsedRent,
        depositAmount: parsedDeposit,
        checkInTime: buildCheckInTimestamp(editFormData.checkInDate, new Date(guest.checkInTime)),
        checkOutTime: editFormData.checkOutDate ? buildCheckoutDateTimeIso(editFormData.checkOutDate) : null
      });

      setSuccess('Guest check-in updated successfully');
      cancelEditGuest();
      await refreshCurrentView(guest.dailyStatusId);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update guest check-in'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="management-container guest-checkin-container guest-checkin-mobile-layout">
      <header className="guest-checkin-page-header">
        <div>
          <span className="guest-checkin-eyebrow">VISITOR OPERATIONS</span>
          <h2 className="section-heading">Guest check-in</h2>
          <p>Manage arrivals, stays and visitor records across your property.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary guest-checkin-add-button"
          onClick={() => {
            const today = getDateInputValue(new Date());
            setViewMode('daily');
            setSelectedDate(today);
            setFormData((prev) => ({ ...prev, checkInDate: today }));
            setShowAddGuestForm(true);
            setError(null);
          }}
        >
          <span aria-hidden="true">+</span>
          Add guest
        </button>
      </header>

      <div className="toolbar guest-checkin-toolbar guest-checkin-topbar">
        <div className="guest-checkin-toolbar-group guest-checkin-toolbar-inline">
          <label className="guest-checkin-filter-label">
            <span>View</span>
            <select
              className="sort-select"
              value={viewMode}
              onChange={(e) => {
                const nextMode = e.target.value as 'daily' | 'weekly' | 'monthly' | 'yearly';
                setViewMode(nextMode);
                if (nextMode !== 'daily') {
                  setShowAddGuestForm(false);
                }
                if (nextMode === 'yearly') {
                  setSelectedDate(`${selectedDate.slice(0, 4)}-01-01`);
                } else if (nextMode === 'monthly') {
                  setSelectedDate(`${selectedDate.slice(0, 7)}-01`);
                }
              }}
            >
              <option value="daily">Daily View</option>
              <option value="weekly">Weekly Consolidated</option>
              <option value="monthly">Monthly Consolidated</option>
              <option value="yearly">Yearly Consolidated</option>
            </select>
          </label>

          <label className="guest-checkin-filter-label">
            <span>
              {viewMode === 'daily' ? 'Date' : viewMode === 'monthly' ? 'Month' : viewMode === 'yearly' ? 'Year' : 'Week'}
            </span>
            <input
              type={viewMode === 'monthly' ? 'month' : viewMode === 'yearly' ? 'number' : 'date'}
              className="sort-select"
              value={viewMode === 'monthly'
                ? selectedDate.slice(0, 7)
                : viewMode === 'yearly'
                  ? selectedDate.slice(0, 4)
                  : selectedDate}
              min={viewMode === 'yearly' ? '1900' : undefined}
              max={viewMode === 'yearly' ? '9999' : undefined}
              step={viewMode === 'yearly' ? '1' : undefined}
              onChange={(e) => {
                const selectedValue = e.target.value;
                const nextDate = viewMode === 'monthly'
                  ? (selectedValue ? `${selectedValue}-01` : '')
                  : viewMode === 'yearly'
                    ? (/^\d{4}$/.test(selectedValue) ? `${selectedValue}-01-01` : '')
                    : selectedValue;
                setSelectedDate(nextDate);
                if (showAddGuestForm) {
                  setFormData((prev) => ({ ...prev, checkInDate: nextDate }));
                }
              }}
            />
          </label>
        </div>

        <div className="guest-checkin-toolbar-group guest-checkin-toolbar-search">
          <div className="guest-phone-filter-group">
            <label className="guest-checkin-search-label" htmlFor="guest-checkin-search">Search guests</label>
            <GuestAutocompleteInput
              id="guest-checkin-search"
              inputClassName="search-input guest-phone-filter-input"
              placeholder="Name, phone, room or purpose"
              value={phoneFilter}
              suggestions={guestSearchOptions.map(({ key, value }) => ({
                id: key,
                label: key.startsWith('room:') ? `Room ${value}` : value,
                detail: key.startsWith('purpose:')
                  ? 'Purpose'
                  : key.startsWith('name:')
                    ? 'Guest name'
                    : key.startsWith('room:')
                      ? 'Room number'
                      : 'Phone number',
                guestName: value,
                phoneNumber: ''
              }))}
              onChange={setPhoneFilter}
              onSelect={(suggestion) => setPhoneFilter(suggestion.label)}
            />
            {phoneFilter && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPhoneFilter('')}
              >
                Clear
              </button>
            )}
            {roomFilter && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setRoomFilter('')}
              >
                Clear Room {roomFilter}
              </button>
            )}
          </div>
        </div>

        <div className="guest-checkin-refresh-control">
          <button
            className="btn btn-secondary guest-checkin-refresh-button"
            onClick={() => {
              if (viewMode === 'daily') {
                fetchGuestCheckins(selectedStatus ? selectedStatus.id : null);
                return;
              }
              fetchConsolidatedGuestCheckins(viewMode);
            }}
            disabled={!selectedDate || loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {loading && (
            <span className="guest-checkin-refresh-progress" role="progressbar" aria-label="Refreshing guest check-ins">
              <span />
            </span>
          )}
        </div>
      </div>

      {(selectedStatus || viewMode !== 'daily') && (
        <div className="filter-info guest-checkin-filter-info guest-checkin-status-bar">
          <p>
            {viewMode === 'daily' && selectedStatus && `Managing guest entries for ${new Date(selectedStatus.date).toLocaleDateString()}`}
            {viewMode === 'weekly' && `Weekly consolidated view around ${new Date(selectedDate).toLocaleDateString()}`}
            {viewMode === 'monthly' && `Monthly consolidated view for ${new Date(`${selectedDate.slice(0, 7)}-02`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`}
            {viewMode === 'yearly' && `Yearly consolidated view for ${selectedDate.slice(0, 4)}`}
          </p>
          <p>
            {phoneFilter.trim() || roomFilter.trim()
              ? `Showing ${filteredGuestCheckins.length} guest check-in${filteredGuestCheckins.length === 1 ? '' : 's'}${roomFilter.trim() ? ` in Room ${roomFilter}` : ''}${phoneFilter.trim() ? ` matching ${phoneFilter}` : ''} across all periods`
              : `Showing ${Math.min(guestCheckins.length, consolidatedStats.totalGuests)} of ${consolidatedStats.totalGuests} guest check-in${consolidatedStats.totalGuests === 1 ? '' : 's'}`}
          </p>
        </div>
      )}

      <div className="items-grid guest-checkin-stats-grid" style={{ marginBottom: '1rem' }}>
        <div className="item-card guest-checkin-stat-card">
          <span className="guest-stat-label">Total Guests</span>
          <strong>{consolidatedStats.totalGuests}</strong>
        </div>
        <div className="item-card guest-checkin-stat-card">
          <span className="guest-stat-label">Active</span>
          <strong>{consolidatedStats.activeGuests}</strong>
        </div>
        <div className="item-card guest-checkin-stat-card">
          <span className="guest-stat-label">Checked Out</span>
          <strong>{consolidatedStats.checkedOutGuests}</strong>
        </div>
        <div className="item-card guest-checkin-stat-card">
          <span className="guest-stat-label">Total Daily Rent</span>
          <strong>₹{consolidatedStats.totalRent.toFixed(2)}</strong>
        </div>
        <div className="item-card guest-checkin-stat-card">
          <span className="guest-stat-label">Total Deposit</span>
          <strong>₹{consolidatedStats.totalDeposit.toFixed(2)}</strong>
        </div>
      </div>

      {error && <div className="error-message" role="alert">{error}</div>}
      {success && <div className="success-message" role="status">{success}</div>}

      <div className="guest-checkin-main-grid">
        {showAddGuestForm && (
          <section className="guest-checkin-add-section guest-checkin-panel" aria-labelledby="guest-checkin-form-title">
            <div className="guest-checkin-panel-header">
              <div>
                <span className="guest-checkin-eyebrow">NEW VISITOR</span>
                <h3 id="guest-checkin-form-title">Add guest check-in</h3>
                <p>Enter the guest details and assign their visiting room.</p>
              </div>
            </div>
            {formCamera && (
              <CameraCapture
                label={formCamera}
                onCapture={(file) => {
                  setFormFiles(prev => ({ ...prev, [formCamera]: file }));
                  setFormCamera(null);
                }}
                onCancel={() => setFormCamera(null)}
              />
            )}
            <form className="guest-checkin-form" onSubmit={handleCreateCheckin}>
              <div className="guest-checkin-field">
                <label htmlFor="guest-checkin-date">Check-in date</label>
                <input
                  id="guest-checkin-date"
                  type="date"
                  value={formData.checkInDate}
                  max={formatDateForInput(new Date())}
                  onChange={(e) => {
                    setFormData(prev => ({ ...prev, checkInDate: e.target.value }));
                    setSelectedDate(e.target.value);
                  }}
                  required
                />
              </div>
              <div className="guest-checkin-form-grid">
                <div className="guest-checkin-field">
                  <label htmlFor="guest-checkin-name">Guest name</label>
                  <GuestAutocompleteInput
                    id="guest-checkin-name"
                    placeholder="Enter full name"
                    value={formData.guestName}
                    suggestions={guestNameSuggestions.map((suggestion) => ({
                      id: `name:${suggestion.name.toLocaleLowerCase()}:${suggestion.phoneNumber}`,
                      label: suggestion.name,
                      detail: suggestion.phoneNumber ? `Phone ${suggestion.phoneNumber}` : undefined,
                      guestName: suggestion.name,
                      phoneNumber: suggestion.phoneNumber
                    }))}
                    required
                    onChange={(nextValue) => {
                      setFormData(prev => ({ ...prev, guestName: nextValue }));
                      applyPreviousEntrySuggestion('guestName', nextValue);
                    }}
                    onSelect={(suggestion) => {
                      setFormData((prev) => ({
                        ...prev,
                        guestName: suggestion.guestName,
                        phoneNumber: suggestion.phoneNumber || prev.phoneNumber
                      }));
                    }}
                  />
                  {guestNameValidationMessage && <span className="guest-checkin-field-error">{guestNameValidationMessage}</span>}
                </div>
                <div className="guest-checkin-field">
                  <label htmlFor="guest-checkin-phone">Phone number</label>
                  <GuestAutocompleteInput
                    id="guest-checkin-phone"
                    placeholder="10-digit mobile number"
                    value={formData.phoneNumber}
                    inputMode="numeric"
                    maxLength={10}
                    suggestions={guestPhoneSuggestions.map((suggestion) => ({
                      id: `phone:${suggestion.phoneNumber}`,
                      label: suggestion.phoneNumber,
                      detail: suggestion.guestName,
                      guestName: suggestion.guestName,
                      phoneNumber: suggestion.phoneNumber
                    }))}
                    required
                    onChange={(nextValue) => {
                      handlePhoneChange(nextValue);
                      applyPreviousEntrySuggestion('phoneNumber', nextValue);
                    }}
                    onSelect={(suggestion) => {
                      setFormData((prev) => ({
                        ...prev,
                        guestName: suggestion.guestName || prev.guestName,
                        phoneNumber: suggestion.phoneNumber
                      }));
                    }}
                  />
                  {phoneValidationMessage && <span className="guest-checkin-field-error">{phoneValidationMessage}</span>}
                </div>
                <div className="guest-checkin-field">
                  <SearchableDropdown
                    inputId="guest-checkin-room"
                    label="Visiting room"
                    options={rooms.map((room) => ({
                      id: room.id,
                      label: `Room ${room.number}`,
                      value: `Room ${room.number} ${room.rent}`,
                      optionBadgeText: `₹${room.rent}`
                    }))}
                    value={rooms.find((room) => room.number === formData.visitingRoomNo)?.id ?? null}
                    onChange={(option) => {
                      const room = rooms.find((item) => item.id === Number(option.id));
                      if (room) {
                        handleRoomChange(room.number);
                      }
                    }}
                    placeholder={rooms.length ? 'Select a room' : 'No rooms available'}
                    searchPlaceholder="Search room number..."
                    disabled={rooms.length === 0}
                  />
                  {roomValidationMessage && <span className="guest-checkin-field-error">{roomValidationMessage}</span>}
                </div>
                <div className="guest-checkin-field">
                          <label htmlFor="guest-checkin-rent">Rent for 1 day <span>(₹)</span></label>
                  <input
                    id="guest-checkin-rent"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={formData.rentAmount}
                    onChange={(e) => setFormData(prev => ({ ...prev, rentAmount: e.target.value }))}
                    required
                  />
                  {rentValidationMessage && <span className="guest-checkin-field-error">{rentValidationMessage}</span>}
                </div>
                <div className="guest-checkin-field">
                  <label htmlFor="guest-checkin-deposit">Deposit amount <span>(₹)</span></label>
                  <input
                    id="guest-checkin-deposit"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={formData.depositAmount}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setFormData(prev => ({ ...prev, depositAmount: nextValue }));
                      applyPreviousEntrySuggestion('depositAmount', nextValue);
                    }}
                    required
                  />
                  {depositValidationMessage && <span className="guest-checkin-field-error">{depositValidationMessage}</span>}
                </div>
                <div className="guest-checkin-field guest-checkin-field-wide">
                  <label htmlFor="guest-checkin-purpose">Visit purpose</label>
                  <textarea
                    id="guest-checkin-purpose"
                    placeholder="Briefly describe the reason for the visit"
                    rows={3}
                    value={formData.purpose}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setFormData(prev => ({ ...prev, purpose: nextValue }));
                      applyPreviousEntrySuggestion('purpose', nextValue);
                    }}
                    required
                  />
                  {purposeValidationMessage && <span className="guest-checkin-field-error">{purposeValidationMessage}</span>}
                </div>
              </div>

              <div className="guest-checkin-uploads">
                <div className="guest-checkin-upload-card">
                  <div>
                    <label htmlFor="guest-checkin-proof">Identity document</label>
                    <span>Optional · Upload an ID or proof of identity</span>
                  </div>
                  <input
                    id="guest-checkin-proof"
                    type="file"
                    accept="image/*"
                    onChange={(e) => setFormFiles(prev => ({ ...prev, proof: e.target.files?.[0] ?? null }))}
                  />
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => setFormCamera('proof')}>
                    Capture
                  </button>
                  {formFiles.proof && <span className="guest-checkin-selected-file">{formFiles.proof.name}</span>}
                </div>
                <div className="guest-checkin-upload-card">
                  <div>
                    <label htmlFor="guest-checkin-photo">Guest photo</label>
                    <span>Optional · Take or upload a visitor photo</span>
                  </div>
                  <input
                    id="guest-checkin-photo"
                    type="file"
                    accept="image/*"
                    onChange={(e) => setFormFiles(prev => ({ ...prev, photo: e.target.files?.[0] ?? null }))}
                  />
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => setFormCamera('photo')}>
                    Capture
                  </button>
                  {formFiles.photo && <span className="guest-checkin-selected-file">{formFiles.photo.name}</span>}
                </div>
              </div>

              <div className="guest-checkin-form-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddGuestForm(false)} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-success" disabled={saving || !formData.checkInDate || !isFormValid}>
                  {saving ? 'Saving guest…' : 'Confirm check-in'}
                </button>
              </div>
              {saving && createUploadProgress > 0 && (
                <div style={{ marginTop: '0.75rem', width: '100%', maxWidth: 340 }}>
                  <div style={{ height: 10, background: '#e5e7eb', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.max(0, Math.min(100, createUploadProgress))}%`,
                        height: '100%',
                        background: '#16a34a',
                        transition: 'width 0.2s ease'
                      }}
                    />
                  </div>
                  <div style={{ marginTop: 4, fontSize: '0.8rem', color: '#14532d' }}>
                    Uploading documents {Math.max(0, Math.min(100, createUploadProgress))}%
                  </div>
                </div>
              )}
            </form>
          </section>
        )}
      </div>

      <div className="guest-checkin-list-panel">
        {loading || guestSearchLoading || (
          phoneFilter.trim()
          && guestSearchResults?.query.toLowerCase() !== phoneFilter.trim().toLowerCase()
        ) ? (
          <LoadingSpinner />
        ) : filteredGuestCheckins.length === 0 ? (
          <div className="no-results-message">
            <p>
              {phoneFilter
                ? 'No guest check-ins match the search.'
                : 'No guest check-ins found for the selected date.'}
            </p>
          </div>
        ) : (
          <div className="items-grid guest-checkin-list-grid">
            {visibleActiveGuestCheckins.length > 0 && (
              <h3 className="guest-checkin-group-heading active-guests-heading">
                Active Guests ({phoneFilter.trim() || roomFilter.trim() ? activeGuestCheckins.length : consolidatedStats.activeGuests})
              </h3>
            )}
            {[...visibleActiveGuestCheckins, ...visibleCheckedOutGuestCheckins].map((guest, index) => {
              const isCheckedOut = Boolean(guest.checkOutTime);
              const isFirstCheckedOut = isCheckedOut && index === visibleActiveGuestCheckins.length;
              const isCollapsed = collapsedGuestIds[guest.id] ?? true;
              const stayDays = getGuestStayDays(guest);
              return (
                <Fragment key={guest.id}>
                  {isFirstCheckedOut && (
                    <h3 className="guest-checkin-group-heading checked-out-guests-heading">
                      <button
                        type="button"
                        className="guest-checkin-group-toggle"
                        aria-expanded={!checkedOutGroupCollapsed}
                        onClick={() => setCheckedOutGroupCollapsed((collapsed) => !collapsed)}
                      >
                        <span>Checked-Out Guests ({phoneFilter.trim() ? checkedOutGuestCheckins.length : consolidatedStats.checkedOutGuests})</span>
                        <svg
                          className={checkedOutGroupCollapsed ? '' : 'is-expanded'}
                          viewBox="0 0 20 20"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path d="m6.5 8 3.5 3.5L13.5 8" />
                        </svg>
                      </button>
                    </h3>
                  )}
                  {(!isCheckedOut || !checkedOutGroupCollapsed) && (
                    <div className={`item-card guest-checkin-card${isCollapsed ? ' is-collapsed' : ''}${isCheckedOut ? ' checked-out' : ''}`}>
                  <div className="item-header">
                    <div className="guest-card-title-block">
                      <div className="guest-card-person">
                        <span className="guest-card-avatar" aria-hidden="true">
                          {guest.guestName
                            .trim()
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((namePart) => namePart[0])
                            .join('')
                            .toUpperCase()}
                        </span>
                        <div className="guest-card-name-block">
                          <h4>{guest.guestName}</h4>
                          <span className={`guest-card-status ${isCheckedOut ? 'checked-out' : 'active'}`}>
                            <span className="guest-status-dot" aria-hidden="true" />
                            {isCheckedOut ? 'Checked Out' : 'Currently Active'}
                          </span>
                        </div>
                      </div>
                      <div className="guest-card-summary">
                        <span className="guest-summary-phone">
                          <span aria-hidden="true">☎</span>
                          {guest.phoneNumber || 'No phone number'}
                        </span>
                        <span className="guest-summary-room">
                          <span aria-hidden="true">⌂</span>
                          {guest.visitingRoomNo
                            ? (
                              <>
                                <span className="guest-room-label">Room</span>
                                <strong>{guest.visitingRoomNo}</strong>
                              </>
                            )
                            : 'No room assigned'}
                        </span>
                        <span className="guest-summary-checkin guest-summary-date">
                          <span aria-hidden="true">◷</span>
                          Check-in: {new Date(guest.checkInTime).toLocaleString()}
                        </span>
                        <div className="guest-summary-stay">
                          <span
                            className="guest-stay-battery"
                            role="img"
                            aria-label={`Stayed ${stayDays} day${stayDays === 1 ? '' : 's'}`}
                            title={`${stayDays} day${stayDays === 1 ? '' : 's'} stayed`}
                          >
                            <span
                              className="guest-stay-battery-fill"
                              style={{ width: `${Math.min(stayDays, 7) / 7 * 100}%` }}
                            />
                          </span>
                          <strong>{stayDays} day{stayDays === 1 ? '' : 's'}</strong>
                        </div>
                      </div>
                    </div>
                    <div className="item-actions">
                      {!isCheckedOut && (
                        <input
                          type="date"
                          className="sort-select"
                          value={getSelectedCheckoutDate(guest)}
                          aria-label={`Check-out date for ${guest.guestName}`}
                          title="Check-out date (defaults to the selected calendar date)"
                          min={formatDateForInput(guest.checkInTime)}
                          max={formatDateForInput(new Date())}
                          onChange={(e) => {
                            const value = e.target.value;
                            setCheckoutDates(prev => ({ ...prev, [guest.id]: value }));
                          }}
                          disabled={saving}
                          style={{ minWidth: '150px' }}
                        />
                      )}
                      <button
                        type="button"
                        className="guest-checkin-icon-button success"
                        onClick={() => handleCheckout(guest)}
                        disabled={isCheckedOut || saving}
                        title={isCheckedOut ? 'Checked out' : 'Check out guest'}
                        aria-label={isCheckedOut ? 'Checked out' : 'Check out guest'}
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        className="guest-checkin-icon-button secondary"
                        onClick={() => editingGuest?.id === guest.id ? cancelEditGuest() : startEditGuest(guest)}
                        disabled={saving}
                        title={editingGuest?.id === guest.id ? 'Cancel edit' : 'Edit guest'}
                        aria-label={editingGuest?.id === guest.id ? 'Cancel edit' : 'Edit guest'}
                      >
                        {editingGuest?.id === guest.id ? '×' : '✎'}
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          className="guest-checkin-icon-button danger"
                          onClick={() => handleDelete(guest)}
                          disabled={saving}
                          title="Delete guest"
                          aria-label="Delete guest"
                        >
                          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />
                          </svg>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-collapse-icon"
                        onClick={() => toggleGuestCard(guest.id)}
                        aria-expanded={!isCollapsed}
                        title={isCollapsed ? 'Expand' : 'Collapse'}
                      >
                        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                          <path d="m6.5 8 3.5 3.5L13.5 8" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="guest-card-content">
                      {editingGuest?.id === guest.id && editFormData ? (
                        <div className="guest-checkin-edit-form">
                          <div className="guest-checkin-edit-header">
                            <div>
                              <span className="guest-checkin-edit-eyebrow">Guest record</span>
                              <h4>Edit check-in details</h4>
                              <p>Update the guest information, stay dates, and charges.</p>
                            </div>
                            <span className="guest-checkin-edit-badge">Editing</span>
                          </div>

                          <fieldset className="guest-checkin-edit-section">
                            <legend>Guest information</legend>
                            <div className="guest-checkin-edit-grid">
                              <div className="guest-checkin-edit-field">
                                <label htmlFor={`edit-guest-name-${guest.id}`}>Guest name <span>*</span></label>
                                <input
                                  id={`edit-guest-name-${guest.id}`}
                                  type="text"
                                  autoComplete="name"
                                  value={editFormData.guestName}
                                  onChange={(e) => setEditFormData(prev => prev ? { ...prev, guestName: e.target.value } : prev)}
                                />
                              </div>
                              <div className="guest-checkin-edit-field">
                                <label htmlFor={`edit-guest-phone-${guest.id}`}>Phone number <span>*</span></label>
                                <input
                                  id={`edit-guest-phone-${guest.id}`}
                                  type="tel"
                                  value={editFormData.phoneNumber}
                                  maxLength={10}
                                  inputMode="numeric"
                                  autoComplete="tel"
                                  onChange={(e) => setEditFormData(prev => prev ? { ...prev, phoneNumber: normalizePhoneDigits(e.target.value) } : prev)}
                                />
                              </div>
                              <div className="guest-checkin-edit-field">
                                <label htmlFor={`edit-guest-room-${guest.id}`}>Visiting room</label>
                                <select
                                  id={`edit-guest-room-${guest.id}`}
                                  value={editFormData.visitingRoomNo}
                                  onChange={(e) => {
                                    const matchedRoom = rooms.find(r => r.number.trim() === e.target.value.trim());
                                    setEditFormData(prev => prev ? {
                                      ...prev,
                                      visitingRoomNo: e.target.value,
                                      rentAmount: matchedRoom ? String(matchedRoom.rent ?? prev.rentAmount) : prev.rentAmount
                                    } : prev);
                                  }}
                                >
                                  <option value="">Select a room</option>
                                  {rooms.map((room) => (
                                    <option key={room.id} value={room.number.trim()}>Room {room.number} (Rent: {room.rent})</option>
                                  ))}
                                </select>
                              </div>
                              <div className="guest-checkin-edit-field guest-checkin-edit-field-wide">
                                <label htmlFor={`edit-guest-purpose-${guest.id}`}>Purpose of visit <span>*</span></label>
                                <textarea
                                  id={`edit-guest-purpose-${guest.id}`}
                                  rows={3}
                                  value={editFormData.purpose}
                                  onChange={(e) => setEditFormData(prev => prev ? { ...prev, purpose: e.target.value } : prev)}
                                />
                              </div>
                            </div>
                          </fieldset>

                          <fieldset className="guest-checkin-edit-section">
                            <legend>Stay dates &amp; charges</legend>
                            <div className="guest-checkin-edit-grid">
                              <div className="guest-checkin-edit-field">
                                <label htmlFor={`edit-guest-checkin-${guest.id}`}>Check-in date <span>*</span></label>
                                <input
                                  id={`edit-guest-checkin-${guest.id}`}
                                  type="date"
                                  value={editFormData.checkInDate}
                                  max={formatDateForInput(new Date())}
                                  onChange={(e) => setEditFormData(prev => prev ? { ...prev, checkInDate: e.target.value } : prev)}
                                />
                              </div>
                              <div className="guest-checkin-edit-field">
                                <label htmlFor={`edit-guest-checkout-${guest.id}`}>Check-out date <span className="optional">(optional)</span></label>
                                <input
                                  id={`edit-guest-checkout-${guest.id}`}
                                  type="date"
                                  value={editFormData.checkOutDate}
                                  min={editFormData.checkInDate}
                                  max={formatDateForInput(new Date())}
                                  onChange={(e) => setEditFormData(prev => prev ? { ...prev, checkOutDate: e.target.value } : prev)}
                                />
                                <small>Leave blank if the guest has not checked out.</small>
                              </div>
                              <div className="guest-checkin-edit-field">
                                <label htmlFor={`edit-guest-rent-${guest.id}`}>Rent for 1 day</label>
                                <div className="guest-checkin-edit-input-prefix">
                                  <span aria-hidden="true">₹</span>
                                  <input
                                    id={`edit-guest-rent-${guest.id}`}
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={editFormData.rentAmount}
                                    onChange={(e) => setEditFormData(prev => prev ? { ...prev, rentAmount: e.target.value } : prev)}
                                  />
                                </div>
                              </div>
                              <div className="guest-checkin-edit-field">
                                <label htmlFor={`edit-guest-deposit-${guest.id}`}>Deposit amount</label>
                                <div className="guest-checkin-edit-input-prefix">
                                  <span aria-hidden="true">₹</span>
                                  <input
                                    id={`edit-guest-deposit-${guest.id}`}
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={editFormData.depositAmount}
                                    onChange={(e) => setEditFormData(prev => prev ? { ...prev, depositAmount: e.target.value } : prev)}
                                  />
                                </div>
                              </div>
                            </div>
                          </fieldset>

                          <GuestFileUploadSection
                            guest={guest}
                            uploading={Boolean(uploadingFiles[guest.id])}
                            uploadProgress={uploadProgressByGuest[guest.id] ?? 0}
                            onUpload={handleUploadFiles}
                          />

                          <div className="guest-checkin-edit-actions">
                            <button
                              type="button"
                              className="btn btn-success"
                              onClick={() => handleUpdateCheckin(guest)}
                              disabled={saving}
                            >
                              {saving ? 'Saving changes...' : 'Save changes'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={cancelEditGuest}
                              disabled={saving}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="guest-card-tab-bar" role="tablist" aria-label="Guest details tabs">
                            <button
                              type="button"
                              className={`guest-card-tab${(guestCardTabs[guest.id] ?? 'overview') === 'overview' ? ' active' : ''}`}
                              onClick={() => setGuestCardTabs(prev => ({ ...prev, [guest.id]: 'overview' }))}
                            >
                              Overview
                            </button>
                            <button
                              type="button"
                              className={`guest-card-tab${(guestCardTabs[guest.id] ?? 'overview') === 'documents' ? ' active' : ''}`}
                              onClick={() => setGuestCardTabs(prev => ({ ...prev, [guest.id]: 'documents' }))}
                            >
                              Documents
                            </button>
                          </div>

                          {(guestCardTabs[guest.id] ?? 'overview') === 'overview' ? (
                            <div className="guest-card-details">
                              <div className="guest-card-detail-header">
                                <div className="guest-card-room-number">
                                  <span>ROOM</span>
                                  <strong>{guest.visitingRoomNo || 'Unassigned'}</strong>
                                </div>
                                <div className="guest-card-timeline">
                                  <div className="guest-card-timeline-item">
                                    <span>Check-in</span>
                                    <strong>{new Date(guest.checkInTime).toLocaleString()}</strong>
                                  </div>
                                  <div className="guest-card-timeline-item">
                                    <span>Check-out</span>
                                    <strong>{guest.checkOutTime ? new Date(guest.checkOutTime).toLocaleString() : 'Still inside'}</strong>
                                  </div>
                                </div>
                              </div>
                              <div className="guest-card-overview-grid">
                                <p><strong>Phone</strong><span>{guest.phoneNumber || 'N/A'}</span></p>
                                <p><strong>Status Date</strong><span>{guest.statusDate ? new Date(guest.statusDate).toLocaleDateString() : 'N/A'}</span></p>
                              </div>
                            </div>
                          ) : (
                            <div className="guest-card-documents">
                              <GuestFileUploadSection
                                guest={guest}
                                uploading={Boolean(uploadingFiles[guest.id])}
                                uploadProgress={uploadProgressByGuest[guest.id] ?? 0}
                                onUpload={handleUploadFiles}
                              />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
                </Fragment>
              );
            })}
            {(visibleGuestCount < orderedGuestCheckins.length ||
              (hasMoreGuestCheckins && viewMode !== 'daily' && !phoneFilter.trim())) && (
              <div
                ref={loadMoreGuestsRef}
                className="guest-checkin-load-more"
                aria-live="polite"
              >
                {loadingMoreGuestCheckins ? (
                  <span>Loading more guests…</span>
                ) : (
                  <button
                    type="button"
                    className="guest-checkin-load-more-button"
                    onClick={loadMoreGuestCheckins}
                    disabled={loading || guestSearchLoading || Boolean(error)}
                  >
                    Load more guests
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
