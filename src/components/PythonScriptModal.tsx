import React, { useState } from 'react';
import { X, Copy, Check, Download, Terminal, BookOpen, AlertTriangle, Cpu } from 'lucide-react';

interface PythonScriptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDownload: () => void;
  codeText: string;
}

export const PythonScriptModal: React.FC<PythonScriptModalProps> = ({
  isOpen,
  onClose,
  onDownload,
  codeText,
}) => {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'code' | 'commands' | 'docs'>('code');

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Terminal className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="font-bold text-sm text-slate-100">
                website_tester.py — Single-File Python + Playwright Script
              </h3>
              <p className="text-[11px] text-slate-400">
                Self-contained Flask server, Playwright multi-context automation, and QA dashboard
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-blue-400" />}
              <span>{copied ? 'Copied!' : 'Copy Python Code'}</span>
            </button>
            <button
              onClick={onDownload}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .py</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer ml-2"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="px-5 pt-2 border-b border-slate-800/80 flex items-center gap-4 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('code')}
            className={`pb-2.5 border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'code' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Python Source Code</span>
          </button>
          <button
            onClick={() => setActiveTab('commands')}
            className={`pb-2.5 border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'commands' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Installation & Commands</span>
          </button>
          <button
            onClick={() => setActiveTab('docs')}
            className={`pb-2.5 border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'docs' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Architecture & Troubleshooting</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 overflow-y-auto flex-1 bg-slate-950/80 text-xs">
          {activeTab === 'code' && (
            <pre className="p-4 bg-slate-950 border border-slate-800/80 rounded-lg text-slate-200 font-mono text-[11px] leading-relaxed overflow-x-auto select-text">
              <code>{codeText}</code>
            </pre>
          )}

          {activeTab === 'commands' && (
            <div className="space-y-4 max-w-3xl mx-auto py-2 font-sans">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <h4 className="font-bold text-sm text-slate-100 mb-2 flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-emerald-400" />
                  1. Python Dependencies Installation
                </h4>
                <p className="text-slate-400 text-xs mb-2">
                  Install Flask and Playwright using standard pip:
                </p>
                <pre className="p-3 bg-slate-950 rounded-lg border border-slate-800 font-mono text-xs text-emerald-300">
                  pip install flask playwright
                </pre>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <h4 className="font-bold text-sm text-slate-100 mb-2 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-blue-400" />
                  2. Playwright Chromium Browser Installation
                </h4>
                <p className="text-slate-400 text-xs mb-2">
                  Download and set up the Chromium browser binaries required for execution:
                </p>
                <pre className="p-3 bg-slate-950 rounded-lg border border-slate-800 font-mono text-xs text-blue-300">
                  playwright install chromium
                </pre>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <h4 className="font-bold text-sm text-slate-100 mb-2 flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-amber-400" />
                  3. Launch the Single-File Dashboard
                </h4>
                <p className="text-slate-400 text-xs mb-2">
                  Run the single Python file in your terminal:
                </p>
                <pre className="p-3 bg-slate-950 rounded-lg border border-slate-800 font-mono text-xs text-amber-300">
                  python website_tester.py
                </pre>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <h4 className="font-bold text-sm text-slate-100 mb-2">
                  4. Access the Dashboard
                </h4>
                <p className="text-slate-400 text-xs mb-2">
                  Open your browser and navigate to:
                </p>
                <pre className="p-3 bg-slate-950 rounded-lg border border-slate-800 font-mono text-xs text-blue-400 font-bold">
                  http://127.0.0.1:5000
                </pre>
              </div>
            </div>
          )}

          {activeTab === 'docs' && (
            <div className="space-y-4 max-w-3xl mx-auto py-2 font-sans">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <h4 className="font-bold text-sm text-slate-100 mb-2 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-blue-400" />
                  How the 20-Session System Works
                </h4>
                <div className="space-y-2 text-slate-300 text-xs leading-relaxed">
                  <p>
                    • <strong>Shared Browser Process, Isolated Contexts:</strong> A single Chromium browser engine instance is spawned via Playwright. Under this browser, up to 20 separate <code>BrowserContext</code> instances are allocated concurrently.
                  </p>
                  <p>
                    • <strong>100% State & Cookie Isolation:</strong> Each BrowserContext possesses its own isolated cookie jar, localStorage, sessionStorage, and cache. Logging in or storing cookies in Session 01 has zero effect on Session 02 through 20.
                  </p>
                  <p>
                    • <strong>Emulation Matrix:</strong> Each session is configured with distinct viewports, User-Agent strings, locales (e.g. en-US, de-DE, ja-JP), and timezones to test responsiveness and localization simultaneously.
                  </p>
                  <p>
                    • <strong>Resource Safety:</strong> As soon as a session finishes or is stopped, its page and context are immediately closed using <code>await context.close()</code>, eliminating memory leaks and preventing orphan Chromium processes.
                  </p>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <h4 className="font-bold text-sm text-slate-100 mb-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  Common Errors and Fixes
                </h4>
                <div className="space-y-3 text-xs">
                  <div className="border-l-2 border-amber-500 pl-3">
                    <p className="font-bold text-slate-200">1. Error: "Executable doesn't exist at /root/.cache/ms-playwright/..."</p>
                    <p className="text-slate-400 mt-0.5">
                      Fix: Run <code>playwright install chromium</code> in your terminal to download the headless browser binaries.
                    </p>
                  </div>
                  <div className="border-l-2 border-amber-500 pl-3">
                    <p className="font-bold text-slate-200">2. Error: "net::ERR_CONNECTION_REFUSED" or "net::ERR_NAME_NOT_RESOLVED"</p>
                    <p className="text-slate-400 mt-0.5">
                      Fix: Verify that your target URL is reachable, spelled correctly, and that local servers (like localhost:3000) are actively running.
                    </p>
                  </div>
                  <div className="border-l-2 border-amber-500 pl-3">
                    <p className="font-bold text-slate-200">3. High CPU or RAM usage during 20 sessions</p>
                    <p className="text-slate-400 mt-0.5">
                      Fix: The script uses <code>--disable-dev-shm-usage</code> and <code>--no-sandbox</code> flags. If running on a low-RAM machine (e.g. 4GB), start with 5 to 10 sessions.
                    </p>
                  </div>
                  <div className="border-l-2 border-amber-500 pl-3">
                    <p className="font-bold text-slate-200">4. Port 5000 already in use</p>
                    <p className="text-slate-400 mt-0.5">
                      Fix: On macOS, AirPlay Receiver uses port 5000. You can disable AirPlay in System Preferences or run <code>PORT=5050 python website_tester.py</code>.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
