import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import './ManagementStyles.css';
import './MonthlyMeterReading.css';

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return entities[character];
  });

export default function RoomQrGenerator(): JSX.Element {
  const [roomNumber, setRoomNumber] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handlePrint = () => {
    const normalizedRoomNumber = roomNumber.trim();
    if (!normalizedRoomNumber) {
      setError('Please enter a room number before printing the QR code.');
      return;
    }

    const qrSvg = document.querySelector('.room-qr-generator-container .qr-generator-preview svg');
    if (!qrSvg) {
      setError('QR code is not ready to print. Please try again.');
      return;
    }

    const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      new XMLSerializer().serializeToString(qrSvg)
    )}`;
    const printWindow = window.open('', '_blank', 'width=520,height=700');
    if (!printWindow) {
      setError('Popup blocked. Please allow popups and retry printing.');
      return;
    }

    const safeRoomNumber = escapeHtml(normalizedRoomNumber);
    printWindow.document.open();
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>Room ${safeRoomNumber} QR Label</title>
        <style>
          body { margin: 0; font-family: Arial, sans-serif; background: #fff; color: #0f172a; }
          .label { width: 380px; margin: 24px auto; border: 2px solid #0f172a; border-radius: 12px; padding: 20px; text-align: center; }
          h1 { margin: 0 0 6px; font-size: 28px; }
          p { margin: 0; font-size: 14px; color: #475569; }
          .qr { margin: 18px auto 10px; width: 220px; height: 220px; border: 1px dashed #94a3b8; border-radius: 8px; display: grid; place-items: center; }
          .qr img { width: 200px; height: 200px; }
          .code { margin-top: 6px; font-size: 13px; color: #334155; }
          @media print { body { margin: 0; } .label { margin-top: 8mm; break-inside: avoid; } }
        </style>
      </head>
      <body>
        <div class="label">
          <h1>Room ${safeRoomNumber}</h1>
          <p>Scan this QR to select room in EB meter reading</p>
          <div class="qr"><img src="${dataUri}" alt="Room ${safeRoomNumber} QR" /></div>
          <div class="code">ROOM:${safeRoomNumber}</div>
        </div>
        <script>window.onload = function () { window.print(); };</script>
      </body>
      </html>
    `);
    printWindow.document.close();
    setError(null);
  };

  return (
    <div className="meter-reading-container room-qr-generator-container">
      <h2 className="section-heading">Room QR Generator</h2>
      <p className="room-qr-generator-help">
        Create and print a QR label that selects a room in EB Meter Reading.
      </p>
      {error && <div className="message error">{error}</div>}
      <div className="qr-generator-panel">
        <div className="qr-generator-left">
          <label htmlFor="standalone-qr-room-number">Room Number</label>
          <input
            id="standalone-qr-room-number"
            type="text"
            value={roomNumber}
            onChange={(event) => {
              setRoomNumber(event.target.value);
              setError(null);
            }}
            placeholder="Enter room number"
          />
          <small>Encoded value: ROOM:{roomNumber.trim() || 'N/A'}</small>
          <button
            type="button"
            className="btn-qr-print"
            onClick={handlePrint}
            disabled={!roomNumber.trim()}
          >
            Print QR Label
          </button>
        </div>
        <div className="qr-generator-preview">
          {roomNumber.trim() ? (
            <QRCodeSVG value={`ROOM:${roomNumber.trim()}`} size={180} level="M" includeMargin />
          ) : (
            <div className="qr-generator-empty">Enter a room number to generate QR.</div>
          )}
        </div>
      </div>
    </div>
  );
}
