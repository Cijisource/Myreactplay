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
};

const MAX_FILES = 3;
const MAX_FILE_SIZE = 25 * 1024 * 1024;

function Chat() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [mediaUrls, setMediaUrls] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);

  const mediaKey = useMemo(
    () => messages.flatMap((message) => message.media.map((media) => media.id)).join(','),
    [messages]
  );

  const loadMessages = async () => {
    try {
      const response = await apiService.getChatMessages();
      const incomingMessages: ChatMessage[] = response.data.messages;
      setMessages((currentMessages) => {
        const messagesUnchanged = currentMessages.length === incomingMessages.length &&
          currentMessages.every((message, index) => message.id === incomingMessages[index].id);
        return messagesUnchanged ? currentMessages : incomingMessages;
      });
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load chat messages.');
    } finally {
      setLoading(false);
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
    if (shouldAutoScrollRef.current) {
      endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, mediaUrls]);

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
    files.forEach((file) => formData.append('media', file));

    setSending(true);
    setUploadProgress(files.length > 0 ? 0 : null);
    setError(null);
    try {
      const response = await apiService.sendChatMessage(formData, (progress) => setUploadProgress(progress));
      setMessages((currentMessages) => [...currentMessages, response.data.message]);
      setText('');
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Unable to send your message.');
    } finally {
      setSending(false);
      setUploadProgress(null);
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
        </div>

        <div
          className="chat-thread"
          aria-live="polite"
          onScroll={(event) => {
            const element = event.currentTarget;
            shouldAutoScrollRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
          }}
        >
          {loading && <p className="chat-empty">Loading messages…</p>}
          {!loading && messages.length === 0 && (
            <div className="chat-empty-state">
              <div className="chat-empty-icon" aria-hidden="true">C</div>
              <h2>Your team conversation starts here</h2>
              <p>Send a message or attach a file to get things started.</p>
            </div>
          )}
          {messages.map((message) => {
            const ownMessage = message.userId === user?.id;
            const senderName = ownMessage ? (user?.name || 'You') : message.username;
            return (
              <article className={`chat-message ${ownMessage ? 'own' : ''}`} key={message.id}>
                <div className="chat-avatar" aria-hidden="true">
                  {senderName.trim().charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="chat-message-body">
                  <div className="chat-message-meta">
                    <strong>{senderName}</strong>
                    <time dateTime={message.createdAt}>
                      {new Date(message.createdAt).toLocaleString()}
                    </time>
                  </div>
                  {message.message && <p className="chat-message-text">{message.message}</p>}
                  {message.media.length > 0 && (
                    <div className="chat-attachments">
                      {message.media.map((media) => {
                        const mediaUrl = mediaUrls[media.id];
                        const isPreviewableImage = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(media.mimeType);
                        const isPreviewableVideo = ['video/mp4', 'video/webm', 'video/quicktime'].includes(media.mimeType);
                        return (
                          <div className="chat-attachment" key={media.id}>
                            {mediaUrl && isPreviewableImage ? (
                              <a href={mediaUrl} target="_blank" rel="noreferrer" aria-label={`Open ${media.fileName}`}>
                                <img src={mediaUrl} alt={media.fileName} loading="lazy" />
                              </a>
                            ) : mediaUrl && isPreviewableVideo ? (
                              <video src={mediaUrl} controls preload="metadata">
                                Your browser does not support video playback.
                              </video>
                            ) : mediaUrl ? (
                              <a className="chat-file-download" href={mediaUrl} download={media.fileName}>
                                <span className="chat-file-icon" aria-hidden="true">↓</span>
                                <span>
                                  <strong>{media.fileName}</strong>
                                  <small>{(media.fileSize / (1024 * 1024)).toFixed(2)} MB · Download file</small>
                                </span>
                              </a>
                            ) : (
                              <span className="chat-media-loading">Loading attachment…</span>
                            )}
                            <span className="chat-attachment-name">{media.fileName}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          <div ref={endOfMessagesRef} />
        </div>

        {error && <div className="chat-error" role="alert">{error}</div>}

        <form className="chat-composer" onSubmit={sendMessage}>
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
          <div className="chat-composer-row">
            <label className="chat-attach-button">
              <span aria-hidden="true">+</span>
              <span className="chat-visually-hidden">Attach files</span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={(event) => {
                  addFiles(event.target.files);
                  event.target.value = '';
                }}
              />
            </label>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Write a message…"
              aria-label="Message"
              maxLength={4000}
              rows={2}
            />
            <button className="chat-send-button" type="submit" disabled={sending || (!text.trim() && files.length === 0)}>
              {sending ? 'Sending…' : 'Send'}
              {!sending && <span aria-hidden="true">↑</span>}
            </button>
          </div>
          <div className="chat-composer-hint">
            <span>Any file type · up to 3 files · 25 MB each</span>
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
      </div>
    </section>
  );
}

export default Chat;
