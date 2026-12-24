import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { apiService } from '../api';
import { useAuth } from './AuthContext';
import './Chat.css';

type ChatMedia = {
  id: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
};

type ChatMessage = {
  id: number;
  userId: number;
  username: string;
  message: string | null;
  createdAt: string;
  media: ChatMedia[];
  replyTo: { id: number; username: string; message: string | null } | null;
  reactions: ChatReaction[];
};

type ChatReaction = {
  emoji: string;
  count: number;
  reactedByMe: boolean;
};

type ChatMessagePage = {
  messages: ChatMessage[];
  hasMore: boolean;
};

type ChatSearchPagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

const MAX_FILES = 3;
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const CHAT_SEARCH_DEBOUNCE_MS = 350;
const CHAT_REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🎉'];

const highlightSearchTerms = (text: string, terms: string[]) => {
  const searchTerms = Array.from(new Set(terms.map((term) => term.trim()).filter(Boolean)))
    .sort((left, right) => right.length - left.length);
  if (searchTerms.length === 0) return text;

  const escapedTerms = searchTerms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const segments = text.split(new RegExp(`(${escapedTerms.join('|')})`, 'gi'));
  return segments.map((segment, index) => index % 2 === 1
    ? <mark className="chat-search-highlight" key={`${index}-${segment}`}>{segment}</mark>
    : segment
  );
};

const mergeMessages = (current: ChatMessage[], incoming: ChatMessage[]) => {
  const byId = new Map(current.map((message) => [message.id, message]));
  let changed = false;
  incoming.forEach((message) => {
    const existing = byId.get(message.id);
    const messageUnchanged = existing &&
      existing.userId === message.userId &&
      existing.username === message.username &&
      existing.message === message.message &&
      existing.createdAt === message.createdAt &&
      existing.replyTo?.id === message.replyTo?.id &&
      existing.reactions.length === message.reactions.length &&
      existing.reactions.every((reaction, index) => {
        const incomingReaction = message.reactions[index];
        return reaction.emoji === incomingReaction.emoji &&
          reaction.count === incomingReaction.count &&
          reaction.reactedByMe === incomingReaction.reactedByMe;
      }) &&
      existing.media.length === message.media.length &&
      existing.media.every((media, index) => {
        const incomingMedia = message.media[index];
        return media.id === incomingMedia.id &&
          media.fileName === incomingMedia.fileName &&
          media.mimeType === incomingMedia.mimeType &&
          media.fileSize === incomingMedia.fileSize;
      });

    if (!messageUnchanged) {
      byId.set(message.id, message);
      changed = true;
    }
  });
  if (!changed) return current;

  return Array.from(byId.values()).sort((a, b) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || b.id - a.id
  );
};

function Chat({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searchSender, setSearchSender] = useState('');
  const [searchFrom, setSearchFrom] = useState('');
  const [searchTo, setSearchTo] = useState('');
  const [attachmentsOnly, setAttachmentsOnly] = useState(false);
  const [searchResults, setSearchResults] = useState<ChatMessage[] | null>(null);
  const [searchPagination, setSearchPagination] = useState<ChatSearchPagination | null>(null);
  const [searchDescription, setSearchDescription] = useState('');
  const [searching, setSearching] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [reactionPickerMessageId, setReactionPickerMessageId] = useState<number | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
  const [editMessageText, setEditMessageText] = useState('');
  const [pendingMessageActionId, setPendingMessageActionId] = useState<number | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [mediaUrls, setMediaUrls] = useState<Record<number, string>>({});
  const [imagePreview, setImagePreview] = useState<{ url: string; fileName: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recordingStarting, setRecordingStarting] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imagePreviewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const loadingOlderRef = useRef(false);
  const hasLoadedOlderPageRef = useRef(false);
  const previousScrollHeightRef = useRef<number | null>(null);
  const touchPositionRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingBytesRef = useRef(0);
  const recordingTooLargeRef = useRef(false);
  const recordingFailedRef = useRef(false);
  const recordingTimerRef = useRef<number | null>(null);
  const searchDebounceRef = useRef<number | null>(null);
  const searchRequestIdRef = useRef(0);

  const visibleMessages = searchResults ?? messages;
  const chronologicalMessages = [...visibleMessages].reverse();
  const highlightTerms = searchResults === null ? [] : [searchText, searchSender];
  const mediaKey = useMemo(
    () => visibleMessages.flatMap((message) => message.media.map((media) => media.id)).join(','),
    [visibleMessages]
  );

  const loadMessages = async () => {
    try {
      const response = await apiService.getChatMessages();
      const page: ChatMessagePage = response.data;
      setMessages((currentMessages) => mergeMessages(currentMessages, page.messages));
      if (!hasLoadedOlderPageRef.current) {
        setHasMoreOlder(page.hasMore);
      }
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load chat messages.');
    } finally {
      setLoading(false);
    }
  };

  const loadOlderMessages = async () => {
    if (
      !hasMoreOlder ||
      loading ||
      loadingOlderRef.current ||
      searchResults !== null ||
      messages.length === 0
    ) {
      return;
    }

    const oldestMessage = messages[messages.length - 1];
    const thread = threadRef.current;
    if (!thread) return;

    loadingOlderRef.current = true;
    previousScrollHeightRef.current = thread.scrollHeight;
    setLoadingOlder(true);
    try {
      const response = await apiService.getChatMessages({
        beforeCreatedAt: oldestMessage.createdAt,
        beforeId: oldestMessage.id
      });
      const page: ChatMessagePage = response.data;
      if (page.messages.length === 0) {
        previousScrollHeightRef.current = null;
      }
      setMessages((currentMessages) => mergeMessages(currentMessages, page.messages));
      setHasMoreOlder(page.hasMore);
      hasLoadedOlderPageRef.current = true;
      setError(null);
    } catch (loadError) {
      previousScrollHeightRef.current = null;
      setError(loadError instanceof Error ? loadError.message : 'Unable to load older chat messages.');
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  };

  useEffect(() => {
    void loadMessages();
    const refreshTimer = window.setInterval(() => void loadMessages(), 10000);
    return () => window.clearInterval(refreshTimer);
  }, []);

  useEffect(() => {
    let active = true;
    const objectUrls: string[] = [];
    const mediaIds = mediaKey ? mediaKey.split(',').map(Number) : [];

    Promise.all(mediaIds.map(async (mediaId) => {
      try {
        const response = await apiService.getChatMedia(mediaId);
        const url = URL.createObjectURL(response.data);
        objectUrls.push(url);
        return [mediaId, url] as const;
      } catch {
        if (active) {
          setError('One or more chat attachments could not be loaded.');
        }
        return null;
      }
    })).then((entries) => {
      if (active) {
        setMediaUrls(Object.fromEntries(entries.filter((entry): entry is readonly [number, string] => entry !== null)));
      }
    });

    return () => {
      active = false;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [mediaKey]);

  useEffect(() => {
    if (!imagePreview) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setImagePreview(null);
        window.requestAnimationFrame(() => imagePreviewTriggerRef.current?.focus());
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [imagePreview]);

  const closeImagePreview = () => {
    setImagePreview(null);
    window.requestAnimationFrame(() => imagePreviewTriggerRef.current?.focus());
  };

  useEffect(() => {
    const thread = threadRef.current;
    if (thread && previousScrollHeightRef.current !== null) {
      thread.scrollTop += thread.scrollHeight - previousScrollHeightRef.current;
      previousScrollHeightRef.current = null;
    }

    if (searchResults !== null) {
      threadRef.current?.scrollTo({ top: 0 });
    } else if (shouldAutoScrollRef.current) {
      threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, mediaUrls, searchResults]);

  const runSearch = async (
    event?: FormEvent<HTMLFormElement>,
    page: number = 1,
    queryText: string = searchText,
    senderText: string = searchSender
  ) => {
    event?.preventDefault();
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    const requestId = ++searchRequestIdRef.current;

    if (searchFrom && searchTo && searchFrom > searchTo) {
      setSearching(false);
      setError('The start date must not be later than the end date.');
      return;
    }

    const filters = [
      queryText.trim() || '',
      senderText.trim() ? `sender: ${senderText.trim()}` : '',
      searchFrom ? `from: ${searchFrom}` : '',
      searchTo ? `to: ${searchTo}` : '',
      attachmentsOnly ? 'with attachments' : ''
    ].filter(Boolean);
    const description = filters.length > 0 ? filters.join(' · ') : 'All messages';

    setSearching(true);
    setError(null);
    try {
      const response = await apiService.searchChatMessages({
        q: queryText.trim() || undefined,
        sender: senderText.trim() || undefined,
        from: searchFrom || undefined,
        to: searchTo || undefined,
        attachmentsOnly: attachmentsOnly || undefined,
        page,
        pageSize: 25
      });
      if (requestId !== searchRequestIdRef.current) return;
      setSearchResults(response.data.messages);
      setSearchPagination(response.data.pagination);
      setSearchDescription(description);
    } catch (searchError) {
      if (requestId !== searchRequestIdRef.current) return;
      setError(searchError instanceof Error ? searchError.message : 'Unable to search chat messages.');
    } finally {
      if (requestId === searchRequestIdRef.current) setSearching(false);
    }
  };

  const scheduleSearch = (nextText: string, nextSender: string) => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    searchRequestIdRef.current += 1;
    setSearching(false);

    if (
      !nextText.trim() &&
      !nextSender.trim() &&
      !searchFrom &&
      !searchTo &&
      !attachmentsOnly
    ) {
      setSearchResults(null);
      setSearchPagination(null);
      setSearchDescription('');
      return;
    }

    searchDebounceRef.current = window.setTimeout(() => {
      searchDebounceRef.current = null;
      void runSearch(undefined, 1, nextText, nextSender);
    }, CHAT_SEARCH_DEBOUNCE_MS);
  };

  const handleSearchTextChange = (nextText: string) => {
    setSearchText(nextText);
    scheduleSearch(nextText, searchSender);
  };

  const handleSearchSenderChange = (nextSender: string) => {
    setSearchSender(nextSender);
    scheduleSearch(searchText, nextSender);
  };

  const clearSearch = () => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    searchRequestIdRef.current += 1;
    setSearchText('');
    setSearchSender('');
    setSearchFrom('');
    setSearchTo('');
    setAttachmentsOnly(false);
    setSearching(false);
    setSearchResults(null);
    setSearchPagination(null);
    setSearchDescription('');
    setSearchOpen(false);
    setError(null);
  };

  useEffect(() => () => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
    }
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
    }
    searchRequestIdRef.current += 1;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.ondataavailable = null;
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const addRecordedFile = (file: File) => {
    if (file.size > MAX_FILE_SIZE) {
      setError('This recording exceeds the 25 MB attachment limit. Please record a shorter clip.');
      return;
    }
    setFiles((currentFiles) => [...currentFiles, file]);
    setError(null);
  };

  const startRecording = async () => {
    if (recordingStarting) return;
    if (recording || files.length >= MAX_FILES) {
      setError(`A message can include up to ${MAX_FILES} files, including audio recordings.`);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Audio recording is not supported in this browser. Try a current browser over HTTPS.');
      return;
    }

    setError(null);
    setRecordingStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStreamRef.current = stream;
      const supportedTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mimeType = supportedTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recordingChunksRef.current = [];
      recordingBytesRef.current = 0;
      recordingTooLargeRef.current = false;
      recordingFailedRef.current = false;
      recorder.ondataavailable = (event: BlobEvent) => {
        if (!event.data.size || recordingTooLargeRef.current) return;
        recordingBytesRef.current += event.data.size;
        if (recordingBytesRef.current > MAX_FILE_SIZE) {
          recordingTooLargeRef.current = true;
          if (recorder.state === 'recording') recorder.stop();
          return;
        }
        recordingChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        recordingFailedRef.current = true;
        if (recordingTimerRef.current !== null) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        setError('Audio recording failed. Please check microphone access and try again.');
        setRecording(false);
        recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
        recordingStreamRef.current = null;
      };
      recorder.onstop = () => {
        if (recordingTimerRef.current !== null) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        setRecording(false);
        recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
        recordingStreamRef.current = null;

        if (recordingFailedRef.current) {
          recordingChunksRef.current = [];
          return;
        }

        if (recordingTooLargeRef.current) {
          setError('Recording reached the 25 MB attachment limit. Please record a shorter clip.');
          recordingChunksRef.current = [];
          return;
        }

        const audioType = recorder.mimeType || recordingChunksRef.current[0]?.type || 'audio/webm';
        const extension = audioType.includes('mp4') ? 'm4a' : audioType.includes('ogg') ? 'ogg' : 'webm';
        const recordingFile = new File(
          recordingChunksRef.current,
          `voice-message-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`,
          { type: audioType }
        );
        recordingChunksRef.current = [];
        if (recordingFile.size > 0) {
          addRecordedFile(recordingFile);
        } else {
          setError('No audio was captured. Please try recording again.');
        }
      };

      recorder.start(1000);
      setRecordingSeconds(0);
      setRecording(true);
      setRecordingStarting(false);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((seconds) => seconds + 1);
      }, 1000);
    } catch (recordingError) {
      setRecordingStarting(false);
      recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
      recordingStreamRef.current = null;
      const permissionDenied = recordingError instanceof DOMException &&
        (recordingError.name === 'NotAllowedError' || recordingError.name === 'PermissionDeniedError');
      setError(permissionDenied
        ? 'Microphone access was denied. Allow microphone access in your browser settings to record audio.'
        : 'Unable to start audio recording. Check that a microphone is connected and try again.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const formatRecordingTime = (seconds: number) =>
    `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;

  const addFiles = (selectedFiles: FileList | null) => {
    if (!selectedFiles) return;

    const nextFiles = [...files];
    for (const file of Array.from(selectedFiles)) {
      if (nextFiles.length >= MAX_FILES) {
        setError(`Attach up to ${MAX_FILES} files per message.`);
        break;
      }
      if (file.size > MAX_FILE_SIZE) {
        setError(`${file.name} is larger than 25 MB.`);
        continue;
      }
      nextFiles.push(file);
      setError(null);
    }
    setFiles(nextFiles);
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending || (!text.trim() && files.length === 0)) return;

    const formData = new FormData();
    formData.append('message', text.trim());
    if (replyTo) formData.append('replyToMessageId', String(replyTo.id));
    files.forEach((file) => formData.append('media', file));

    setSending(true);
    setUploadProgress(files.length > 0 ? 0 : null);
    setError(null);
    try {
      const response = await apiService.sendChatMessage(formData, (progress) => setUploadProgress(progress));
      setMessages((currentMessages) => mergeMessages(currentMessages, [response.data.message]));
      setText('');
      setReplyTo(null);
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Unable to send your message.');
    } finally {
      setSending(false);
      setUploadProgress(null);
    }
  };

  const toggleReaction = async (messageId: number, emoji: string) => {
    try {
      const response = await apiService.toggleChatMessageReaction(messageId, emoji);
      const reactions: ChatReaction[] = response.data.reactions;
      setMessages((currentMessages) => currentMessages.map((message) =>
        message.id === messageId ? { ...message, reactions } : message
      ));
      setSearchResults((currentResults) => currentResults?.map((message) =>
        message.id === messageId ? { ...message, reactions } : message
      ) ?? null);
      setReactionPickerMessageId(null);
      setError(null);
    } catch (reactionError) {
      setError(reactionError instanceof Error ? reactionError.message : 'Unable to update message reaction.');
    }
  };

  const startEditingMessage = (message: ChatMessage) => {
    setEditingMessageId(message.id);
    setEditMessageText(message.message || '');
    setReactionPickerMessageId(null);
    setError(null);
  };

  const cancelEditingMessage = () => {
    setEditingMessageId(null);
    setEditMessageText('');
  };

  const saveEditedMessage = async (event: FormEvent<HTMLFormElement>, message: ChatMessage) => {
    event.preventDefault();
    const updatedText = editMessageText.trim();
    if (pendingMessageActionId !== null) return;
    if (!updatedText && message.media.length === 0) {
      setError('A message must contain text or an attachment.');
      return;
    }

    setPendingMessageActionId(message.id);
    setError(null);
    try {
      const response = await apiService.updateChatMessage(message.id, updatedText);
      const savedText: string | null = response.data.message;
      const updateMessage = (currentMessage: ChatMessage): ChatMessage => ({
        ...currentMessage,
        message: currentMessage.id === message.id ? savedText : currentMessage.message,
        replyTo: currentMessage.replyTo?.id === message.id
          ? { ...currentMessage.replyTo, message: savedText }
          : currentMessage.replyTo
      });
      setMessages((currentMessages) => currentMessages.map(updateMessage));
      setSearchResults((currentResults) => currentResults?.map(updateMessage) ?? null);
      cancelEditingMessage();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to edit your message.');
    } finally {
      setPendingMessageActionId(null);
    }
  };

  const deleteMessage = async (message: ChatMessage) => {
    if (pendingMessageActionId !== null) return;
    if (!window.confirm('Delete this message? This action cannot be undone.')) return;

    setPendingMessageActionId(message.id);
    setError(null);
    try {
      await apiService.deleteChatMessage(message.id);
      const removeMessage = (currentMessages: ChatMessage[]) => currentMessages
        .filter((currentMessage) => currentMessage.id !== message.id)
        .map((currentMessage) => currentMessage.replyTo?.id === message.id
          ? { ...currentMessage, replyTo: null }
          : currentMessage);
      setMessages(removeMessage);
      setSearchResults((currentResults) => currentResults === null ? null : removeMessage(currentResults));
      if (replyTo?.id === message.id) setReplyTo(null);
      if (editingMessageId === message.id) cancelEditingMessage();
      setReactionPickerMessageId((currentId) => currentId === message.id ? null : currentId);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Unable to delete your message.');
    } finally {
      setPendingMessageActionId(null);
    }
  };

  return (
    <section className="chat-page">
      <header className="chat-header">
        <div className="chat-heading">
          <div className="chat-heading-icon" aria-hidden="true">C</div>
          <div>
            <p className="chat-eyebrow">TEAM MESSAGING</p>
            <h1>Team chat</h1>
            <p>Share updates and files with your team.</p>
          </div>
        </div>
        <div className="chat-header-actions">
          <span className="chat-live-status"><span aria-hidden="true" />Live</span>
          <button
            className={`chat-search-toggle ${searchOpen ? 'is-active' : ''}`}
            type="button"
            aria-label={searchOpen ? 'Hide chat search' : 'Search chat'}
            aria-expanded={searchOpen}
            onClick={() => setSearchOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 4.5 4.5" />
            </svg>
            Search
          </button>
          <button className="chat-refresh" type="button" onClick={() => void loadMessages()} disabled={loading}>
            <span aria-hidden="true">↻</span>
            Refresh
          </button>
        </div>
      </header>

      <div className="chat-window">
        <div className="chat-window-header">
          <div className="chat-channel-icon" aria-hidden="true">#</div>
          <div className="chat-channel-heading">
            <h2>General</h2>
            <p>Shared team conversation</p>
          </div>
          <div className="chat-window-audience">
            <span aria-hidden="true" />
            Available to your team
          </div>
          <button
            className="chat-close-button"
            type="button"
            aria-label="Close chat"
            title="Close chat"
            onClick={onClose}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <form className="chat-composer" onSubmit={sendMessage}>
          {replyTo && (
            <div className="chat-reply-composer">
              <span>
                Replying to <strong>{replyTo.username}</strong>
                {replyTo.message ? `: ${replyTo.message}` : ' (attachment)'}
              </span>
              <button type="button" aria-label="Cancel reply" onClick={() => setReplyTo(null)}>×</button>
            </div>
          )}
          {files.length > 0 && (
            <div className="chat-selected-files">
              {files.map((file, index) => (
                <span className="chat-selected-file" key={`${file.name}-${file.lastModified}`}>
                  {file.name}
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => setFiles((currentFiles) => currentFiles.filter((_, fileIndex) => fileIndex !== index))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          {(recording || recordingStarting) && (
            <div className="chat-recording-status" role="status" aria-live="polite">
              <span className={`chat-recording-indicator ${recordingStarting ? 'is-pending' : ''}`} />
              <span>{recordingStarting ? 'Waiting for microphone' : 'Recording audio'}</span>
              {recording && <time>{formatRecordingTime(recordingSeconds)}</time>}
              {recording && <button type="button" onClick={stopRecording}>Stop recording</button>}
            </div>
          )}
          <div className="chat-composer-row">
            <label className={`chat-attach-button ${recording || recordingStarting || sending || files.length >= MAX_FILES ? 'is-disabled' : ''}`}>
              <span aria-hidden="true">+</span>
              <span className="chat-visually-hidden">Attach files</span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                disabled={recording || recordingStarting || sending || files.length >= MAX_FILES}
                onChange={(event) => {
                  addFiles(event.target.files);
                  event.target.value = '';
                }}
              />
            </label>
            <button
              className={`chat-record-button ${recording ? 'is-recording' : ''}`}
              type="button"
              onClick={recording ? stopRecording : () => void startRecording()}
              disabled={sending || recordingStarting || (!recording && files.length >= MAX_FILES)}
              aria-label={recording ? 'Stop audio recording' : 'Start audio recording'}
              title={recording ? 'Stop recording' : 'Record audio'}
            >
              {recording ? (
                <span className="chat-record-stop-icon" aria-hidden="true" />
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="9" y="3" width="6" height="12" rx="3" />
                  <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21m-4 0h8" />
                </svg>
              )}
              <span className="chat-visually-hidden">{recording ? 'Stop recording' : 'Record audio'}</span>
            </button>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Write a message…"
              aria-label="Message"
              maxLength={4000}
              rows={2}
              disabled={recording || recordingStarting || sending}
            />
            <button className="chat-send-button" type="submit" disabled={sending || (!text.trim() && files.length === 0)}>
              {sending ? 'Sending…' : 'Send'}
              {!sending && <span aria-hidden="true">↑</span>}
            </button>
          </div>
          <div className="chat-composer-hint">
            <span>Any file type · audio recording · up to 3 files · 25 MB each</span>
            <span className="chat-character-count">{text.length}/4,000</span>
          </div>
          {uploadProgress !== null && (
            <div className="chat-upload-status" role="status">
              <span>Uploading attachments</span>
              <progress max={100} value={uploadProgress}>{uploadProgress}%</progress>
              <span>{uploadProgress}%</span>
            </div>
          )}
        </form>

        {error && <div className="chat-error" role="alert">{error}</div>}

        {searchOpen && (
          <form className="chat-search-panel" onSubmit={(event) => void runSearch(event)}>
            <label className="chat-search-query">
              <span>Search messages, people, and files</span>
              <input
                type="search"
                value={searchText}
                onChange={(event) => handleSearchTextChange(event.target.value)}
                placeholder="Type a word or phrase…"
                maxLength={200}
              />
            </label>
            <div className="chat-search-filters">
              <label>
                <span>From sender</span>
                <input
                  type="search"
                  value={searchSender}
                  onChange={(event) => handleSearchSenderChange(event.target.value)}
                  placeholder="Name"
                  maxLength={255}
                />
              </label>
              <label>
                <span>From date</span>
                <input type="date" value={searchFrom} onChange={(event) => setSearchFrom(event.target.value)} />
              </label>
              <label>
                <span>To date</span>
                <input type="date" value={searchTo} onChange={(event) => setSearchTo(event.target.value)} />
              </label>
              <label className="chat-attachments-filter">
                <input
                  type="checkbox"
                  checked={attachmentsOnly}
                  onChange={(event) => setAttachmentsOnly(event.target.checked)}
                />
                <span>Has attachments</span>
              </label>
              <button className="chat-search-submit" type="submit" disabled={searching}>
                {searching ? 'Searching…' : 'Search'}
              </button>
              {(searchText || searchSender || searchFrom || searchTo || attachmentsOnly || searchResults !== null) && (
                <button className="chat-search-clear" type="button" onClick={clearSearch}>
                  Clear
                </button>
              )}
            </div>
          </form>
        )}

        {searchResults !== null && searchPagination && (
          <div className="chat-search-summary">
            <span>
              {searchPagination.total.toLocaleString()} {searchPagination.total === 1 ? 'result' : 'results'}
              {' for '}<strong>{searchDescription}</strong>
            </span>
            <div className="chat-search-pagination">
              <span>Page {searchPagination.page} of {Math.max(searchPagination.totalPages, 1)}</span>
              <button
                type="button"
                aria-label="Previous results page"
                disabled={searching || searchPagination.page <= 1}
                onClick={() => void runSearch(undefined, searchPagination.page - 1)}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Next results page"
                disabled={searching || searchPagination.page >= searchPagination.totalPages}
                onClick={() => void runSearch(undefined, searchPagination.page + 1)}
              >
                ›
              </button>
              <button type="button" className="chat-return-recent" onClick={clearSearch}>
                Recent
              </button>
            </div>
          </div>
        )}

        <div className="chat-conversation">
          <div
            className="chat-thread"
            ref={threadRef}
          aria-live="polite"
          onScroll={(event) => {
            const element = event.currentTarget;
            shouldAutoScrollRef.current =
              element.scrollHeight - element.scrollTop - element.clientHeight < 80;
            if (element.scrollTop < 80) {
              void loadOlderMessages();
            }
          }}
          onWheel={(event) => {
            const element = event.currentTarget;
            if (
              event.deltaY < 0 &&
              element.scrollTop < 80
            ) {
              void loadOlderMessages();
            }
          }}
          onTouchStart={(event) => {
            touchPositionRef.current = event.touches[0]?.clientY ?? null;
          }}
          onTouchMove={(event) => {
            const touchY = event.touches[0]?.clientY;
            const element = event.currentTarget;
            if (
              touchY !== undefined &&
              touchPositionRef.current !== null &&
              touchY > touchPositionRef.current &&
              element.scrollTop < 80
            ) {
              void loadOlderMessages();
            }
            touchPositionRef.current = touchY ?? null;
          }}
          onTouchEnd={() => {
            touchPositionRef.current = null;
          }}
        >
          {loadingOlder && <p className="chat-history-loading" role="status">Loading older messages…</p>}
          {loading && searchResults === null && <p className="chat-empty">Loading messages…</p>}
          {searching && <p className="chat-empty">Searching chat…</p>}
          {!loading && !searching && visibleMessages.length === 0 && searchResults !== null && (
            <div className="chat-empty-state">
              <div className="chat-empty-icon" aria-hidden="true">⌕</div>
              <h2>No matching messages</h2>
              <p>Try different keywords or broaden your search filters.</p>
            </div>
          )}
          {!loading && !searching && messages.length === 0 && searchResults === null && (
            <div className="chat-empty-state">
              <div className="chat-empty-icon" aria-hidden="true">C</div>
              <h2>Your team conversation starts here</h2>
              <p>Send a message or attach a file to get things started.</p>
            </div>
          )}
          {chronologicalMessages.map((message) => {
            const ownMessage = message.userId === user?.id;
            const senderName = ownMessage ? (user?.name || 'You') : message.username;
            return (
              <article className={`chat-message ${ownMessage ? 'own' : ''}`} key={message.id}>
                <div className="chat-avatar" aria-hidden="true">
                  {senderName.trim().charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="chat-message-body">
                  <div className="chat-message-meta">
                    <strong>{highlightSearchTerms(senderName, highlightTerms)}</strong>
                    <time dateTime={message.createdAt}>
                      {new Date(message.createdAt).toLocaleString()}
                    </time>
                  </div>
                  {ownMessage && (
                    <span className="chat-delivery-status" aria-label="Sent">✓✓</span>
                  )}
                  {message.replyTo && (
                    <blockquote className="chat-reply-preview">
                      <strong>Reply to {message.replyTo.username}</strong>
                      <span>{message.replyTo.message || 'Attachment'}</span>
                    </blockquote>
                  )}
                  {editingMessageId === message.id ? (
                    <form className="chat-edit-form" onSubmit={(event) => void saveEditedMessage(event, message)}>
                      <label className="chat-visually-hidden" htmlFor={`chat-edit-message-${message.id}`}>
                        Edit message
                      </label>
                      <textarea
                        id={`chat-edit-message-${message.id}`}
                        value={editMessageText}
                        onChange={(event) => setEditMessageText(event.target.value)}
                        maxLength={4000}
                        rows={3}
                        autoFocus
                        disabled={pendingMessageActionId === message.id}
                      />
                      <div className="chat-edit-message-footer">
                        <span>{editMessageText.length}/4,000</span>
                        <div>
                          <button
                            type="button"
                            className="chat-message-action"
                            onClick={cancelEditingMessage}
                            disabled={pendingMessageActionId === message.id}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="chat-edit-save"
                            disabled={pendingMessageActionId === message.id}
                          >
                            {pendingMessageActionId === message.id ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    message.message && (
                      <p className="chat-message-text">
                        {highlightSearchTerms(message.message, highlightTerms)}
                      </p>
                    )
                  )}
                  {message.media.length > 0 && (
                    <div className="chat-attachments">
                      {message.media.map((media) => {
                        const mediaUrl = mediaUrls[media.id];
                        const isPreviewableImage = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(media.mimeType);
                        const isPreviewableVideo = ['video/mp4', 'video/webm', 'video/quicktime'].includes(media.mimeType);
                        const isPreviewableAudio = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/aac'].includes(media.mimeType);
                        return (
                          <div className="chat-attachment" key={media.id}>
                            {mediaUrl && isPreviewableImage ? (
                              <button
                                type="button"
                                className="chat-image-open-button"
                                aria-label={`Preview ${media.fileName}`}
                                onClick={(event) => {
                                  imagePreviewTriggerRef.current = event.currentTarget;
                                  setImagePreview({ url: mediaUrl, fileName: media.fileName });
                                }}
                              >
                                <img src={mediaUrl} alt={media.fileName} loading="lazy" />
                              </button>
                            ) : mediaUrl && isPreviewableVideo ? (
                              <video src={mediaUrl} controls preload="metadata">
                                Your browser does not support video playback.
                              </video>
                            ) : mediaUrl && isPreviewableAudio ? (
                              <audio className="chat-audio-player" src={mediaUrl} controls preload="metadata">
                                Your browser does not support audio playback.
                              </audio>
                            ) : mediaUrl ? (
                              <a className="chat-file-download" href={mediaUrl} download={media.fileName}>
                                <span className="chat-file-icon" aria-hidden="true">↓</span>
                                <span>
                                  <strong>{highlightSearchTerms(media.fileName, highlightTerms)}</strong>
                                  <small>{(media.fileSize / (1024 * 1024)).toFixed(2)} MB · Download file</small>
                                </span>
                              </a>
                            ) : (
                              <span className="chat-media-loading">Loading attachment…</span>
                            )}
                            <span className="chat-attachment-name">
                              {highlightSearchTerms(media.fileName, highlightTerms)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="chat-message-actions">
                    <button
                      type="button"
                      className="chat-message-action"
                      onClick={() => {
                        setReplyTo(message);
                        setReactionPickerMessageId(null);
                      }}
                    >
                      Reply
                    </button>
                    {ownMessage && editingMessageId !== message.id && (
                    <>
                      <button
                        type="button"
                        className="chat-message-action"
                        onClick={() => startEditingMessage(message)}
                        disabled={pendingMessageActionId !== null}
                        aria-label="Edit message"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="chat-message-action chat-message-delete"
                        onClick={() => void deleteMessage(message)}
                        disabled={pendingMessageActionId !== null}
                        aria-label="Delete message"
                      >
                        {pendingMessageActionId === message.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </>
                    )}
                    {message.reactions.map((reaction) => (
                      <button
                        type="button"
                        key={reaction.emoji}
                        className={`chat-reaction ${reaction.reactedByMe ? 'is-selected' : ''}`}
                        aria-label={`${reaction.emoji} reaction, ${reaction.count}; ${reaction.reactedByMe ? 'remove yours' : 'add yours'}`}
                        aria-pressed={reaction.reactedByMe}
                        onClick={() => void toggleReaction(message.id, reaction.emoji)}
                      >
                        <span>{reaction.emoji}</span> {reaction.count}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="chat-message-action chat-add-reaction"
                      aria-label="Add emoji reaction"
                      aria-expanded={reactionPickerMessageId === message.id}
                      onClick={() => setReactionPickerMessageId((current) => current === message.id ? null : message.id)}
                    >
                      ☺
                    </button>
                  </div>
                  {reactionPickerMessageId === message.id && (
                    <div className="chat-reaction-picker" aria-label="Choose a reaction">
                      {CHAT_REACTION_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          aria-label={`React with ${emoji}`}
                          onClick={() => void toggleReaction(message.id, emoji)}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          </div>
        </div>

      </div>

      {imagePreview && (
        <div className="chat-image-preview-overlay" onClick={closeImagePreview}>
          <div
            className="chat-image-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-image-preview-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="chat-image-preview-header">
              <h2 id="chat-image-preview-title" title={imagePreview.fileName}>{imagePreview.fileName}</h2>
              <button
                type="button"
                className="chat-image-preview-close"
                onClick={closeImagePreview}
                aria-label="Close image preview"
                autoFocus
              >
                ×
              </button>
            </div>
            <div className="chat-image-preview-content">
              <img src={imagePreview.url} alt={imagePreview.fileName} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default Chat;
