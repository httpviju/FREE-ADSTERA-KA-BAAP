import React from 'react';
import { X, Download, Camera } from 'lucide-react';
import { SessionData } from '../types';

interface ScreenshotModalProps {
  session: SessionData | null;
  onClose: () => void;
}

export const ScreenshotModal: React.FC<ScreenshotModalProps> = ({ session, onClose }) => {
  if (!session || !session.screenshot) return null;

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = session.screenshot!;
    a.download = `${session.name.toLowerCase().replace(/\s+/g, '_')}_screenshot.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-blue-400" />
            <h3 className="font-bold text-sm text-slate-100">
              {session.name} — QA Screenshot Preview
            </h3>
            <span className="text-xs text-slate-400 font-mono">
              ({session.config.name} | {session.config.viewport.width}x{session.config.viewport.height})
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownload}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Content */}
        <div className="p-4 overflow-y-auto flex-1 flex flex-col items-center justify-center bg-slate-950/60">
          <img
            src={session.screenshot}
            alt={`${session.name} Preview`}
            className="max-w-full max-h-[70vh] rounded-lg border border-slate-800 shadow-lg object-contain"
          />
          <div className="mt-3 text-xs text-slate-400 flex flex-wrap items-center justify-center gap-4 font-mono">
            <span>Status: <strong className="text-emerald-400">{session.httpStatus || 200} OK</strong></span>
            <span>Load Time: <strong className="text-slate-200">{session.loadTime}s</strong></span>
            {session.isRedirected ? (
              <span className="text-cyan-300">
                🔀 Redirected: <strong className="text-cyan-400">{session.finalUrl}</strong>{' '}
                <span className="text-slate-500 line-through">({session.redirectFrom})</span>
              </span>
            ) : (
              <span>Final URL: <strong className="text-blue-400">{session.finalUrl}</strong></span>
            )}
            {session.assignedProxy && (
              <span>Proxy: <strong className="text-blue-400">{session.assignedProxy}</strong></span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
