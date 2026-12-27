import React, { useState } from 'react';
import {
  Fingerprint,
  Cpu,
  Monitor,
  Smartphone,
  Globe,
  Shield,
  Layers,
  Sparkles,
  Shuffle,
  Copy,
  Check,
  Code,
  X,
  Zap,
  HardDrive,
  Clock,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import { BrowserFootprint, SessionData } from '../types';
import {
  PRESET_FOOTPRINTS,
  randomizeFootprint,
  generateClientTamperScript,
  generatePlaywrightContextSnippet,
} from '../utils/footprintEngine';

interface FootprintChangerModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: SessionData[];
  onUpdateSessionFootprint: (sessionId: number, footprint: BrowserFootprint) => void;
  onApplyFootprintToAll: (footprint: BrowserFootprint) => void;
  onRandomizeAllFootprints: () => void;
  selectedSessionId?: number | null;
  onAddLog?: (msg: string, level?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const FootprintChangerModal: React.FC<FootprintChangerModalProps> = ({
  isOpen,
  onClose,
  sessions,
  onUpdateSessionFootprint,
  onApplyFootprintToAll,
  onRandomizeAllFootprints,
  selectedSessionId,
  onAddLog,
}) => {
  const [activeSessionId, setActiveSessionId] = useState<number>(selectedSessionId || 1);
  const [activeTab, setActiveTab] = useState<'inspect' | 'presets' | 'code'>('inspect');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Sync selectedSessionId if it changes
  React.useEffect(() => {
    if (selectedSessionId) {
      setActiveSessionId(selectedSessionId);
    }
  }, [selectedSessionId]);

  if (!isOpen) return null;

  const currentSession = sessions.find((s) => s.id === activeSessionId) || sessions[0];
  const targetSessionId = currentSession?.id ?? activeSessionId;
  const activeFp: BrowserFootprint = currentSession?.footprint || PRESET_FOOTPRINTS[0];

  const handleFieldChange = (field: keyof BrowserFootprint, value: any) => {
    const updated: BrowserFootprint = {
      ...activeFp,
      [field]: value,
    };
    onUpdateSessionFootprint(targetSessionId, updated);
  };

  const handleApplyPreset = (preset: BrowserFootprint) => {
    const customized: BrowserFootprint = {
      ...preset,
      id: `fp-session-${targetSessionId}`,
    };
    onUpdateSessionFootprint(targetSessionId, customized);
    if (onAddLog) {
      onAddLog(
        `🎭 Applied preset "${preset.os} - ${preset.browser}" footprint to Session #${targetSessionId}`,
        'info'
      );
    }
  };

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCode(key);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const tamperJs = generateClientTamperScript(activeFp);
  const playwrightPython = generatePlaywrightContextSnippet(activeFp, currentSession?.assignedProxy || undefined);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn">
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl w-full max-w-5xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-purple-500/10 border border-purple-500/30 rounded-lg text-purple-400">
              <Fingerprint className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-100">
                  Browser Footprint & Fingerprint Changer
                </h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-purple-300" /> ANTI-DETECTION QA
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Randomize & customize User-Agent, Viewport, WebGL GPU, CPU Cores, RAM & Hardware Concurrency
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRandomizeAllFootprints}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white transition flex items-center gap-1.5 shadow-md shadow-purple-600/30 cursor-pointer"
              title={`Randomize realistic fingerprints across all ${sessions.length} sessions`}
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Randomize All {sessions.length} Sessions</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Session Selector Bar */}
        <div className="px-5 py-2.5 bg-slate-950/60 border-b border-slate-800/80 flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-semibold whitespace-nowrap">Session:</span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {sessions.slice(0, 10).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveSessionId(s.id)}
                  className={`px-2.5 py-1 rounded text-xs font-mono font-bold transition cursor-pointer ${
                    activeSessionId === s.id
                      ? 'bg-purple-600 text-white shadow-sm shadow-purple-600/50'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  #{s.id}
                </button>
              ))}
              {sessions.length > 10 && (
                <select
                  value={activeSessionId}
                  onChange={(e) => setActiveSessionId(Number(e.target.value))}
                  className="bg-slate-800 text-slate-200 text-xs rounded px-2 py-1 border border-slate-700 focus:outline-none"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      Session #{s.id} ({s.config.type})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('inspect')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === 'inspect'
                  ? 'bg-slate-800 text-purple-300 border border-purple-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 inline mr-1" /> Custom Editor
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('presets')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === 'presets'
                  ? 'bg-slate-800 text-purple-300 border border-purple-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5 inline mr-1" /> Device Presets
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('code')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === 'code'
                  ? 'bg-slate-800 text-purple-300 border border-purple-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Code className="w-3.5 h-3.5 inline mr-1" /> Export Script
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'inspect' && (
            <div className="space-y-5">
              {/* Summary Profile Banner */}
              <div className="p-4 bg-gradient-to-r from-purple-950/40 via-slate-900 to-slate-900 border border-purple-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-mono">
                      Session #{activeSessionId} Active Profile
                    </span>
                    <span className="text-xs text-slate-300 font-semibold">{activeFp.os}</span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                    {activeFp.browser}
                    <span className="text-xs text-slate-400 font-normal">
                      • {activeFp.viewport.width}x{activeFp.viewport.height} ({activeFp.devicePixelRatio}x DPR)
                    </span>
                  </h4>
                  <p className="text-xs text-slate-400 font-mono truncate max-w-2xl">
                    GPU: {activeFp.gpuRenderer}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const randomized = randomizeFootprint(activeFp, activeSessionId + Date.now());
                      onUpdateSessionFootprint(activeSessionId, randomized);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-purple-400" />
                    <span>Re-Roll Session</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyFootprintToAll(activeFp)}
                    className="px-3 py-1.5 text-xs font-semibold bg-purple-900/40 hover:bg-purple-800/50 text-purple-200 rounded-lg border border-purple-600/40 transition flex items-center gap-1.5 cursor-pointer"
                    title={`Apply this exact footprint across all ${sessions.length} sessions`}
                  >
                    <Zap className="w-3.5 h-3.5 text-purple-300" />
                    <span>Apply to All {sessions.length}</span>
                  </button>
                </div>
              </div>

              {/* Grid of Footprint Attributes */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Hardware & System */}
                <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
                    <Cpu className="w-4 h-4 text-purple-400" />
                    <h5 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                      Hardware & Compute Concurrency
                    </h5>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="text-slate-400 block mb-1">CPU Cores (Concurrency)</label>
                      <select
                        value={activeFp.cpuCores}
                        onChange={(e) => handleFieldChange('cpuCores', Number(e.target.value))}
                        className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500"
                      >
                        <option value={4}>4 Cores (Quad-Core)</option>
                        <option value={6}>6 Cores (Hexa-Core / Apple A-series)</option>
                        <option value={8}>8 Cores (Standard / Apple M-series)</option>
                        <option value={12}>12 Cores (High Performance)</option>
                        <option value={16}>16 Cores (Desktop Enthusiast)</option>
                        <option value={24}>24 Cores (Workstation)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-slate-400 block mb-1">Device Memory (RAM)</label>
                      <select
                        value={activeFp.ramGb}
                        onChange={(e) => handleFieldChange('ramGb', Number(e.target.value))}
                        className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500"
                      >
                        <option value={4}>4 GB</option>
                        <option value={6}>6 GB</option>
                        <option value={8}>8 GB</option>
                        <option value={12}>12 GB</option>
                        <option value={16}>16 GB</option>
                        <option value={32}>32 GB</option>
                        <option value={64}>64 GB</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-slate-400 block mb-1">Color Depth</label>
                      <select
                        value={activeFp.colorDepth}
                        onChange={(e) => handleFieldChange('colorDepth', Number(e.target.value))}
                        className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500"
                      >
                        <option value={24}>24-bit (Standard sRGB)</option>
                        <option value={30}>30-bit (Wide Color Gamut P3)</option>
                        <option value={32}>32-bit (HDR Display)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-slate-400 block mb-1">Device Pixel Ratio (DPR)</label>
                      <select
                        value={activeFp.devicePixelRatio}
                        onChange={(e) => handleFieldChange('devicePixelRatio', Number(e.target.value))}
                        className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500"
                      >
                        <option value={1}>1.0x (Standard Desktop)</option>
                        <option value={1.25}>1.25x (125% Scaling)</option>
                        <option value={1.5}>1.5x (150% Scaling)</option>
                        <option value={2}>2.0x (Retina / Mac / iPad)</option>
                        <option value={3}>3.0x (Super Retina / iPhone)</option>
                        <option value={3.5}>3.5x (Quad HD Mobile)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* WebGL GPU Fingerprint */}
                <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
                    <Monitor className="w-4 h-4 text-purple-400" />
                    <h5 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                      WebGL & Graphics Rendering Profile
                    </h5>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="text-slate-400 block mb-1">UNMASKED_VENDOR_WEBGL</label>
                      <input
                        type="text"
                        value={activeFp.gpuVendor}
                        onChange={(e) => handleFieldChange('gpuVendor', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500 font-mono text-[11px]"
                      />
                    </div>

                    <div>
                      <label className="text-slate-400 block mb-1">UNMASKED_RENDERER_WEBGL</label>
                      <input
                        type="text"
                        value={activeFp.gpuRenderer}
                        onChange={(e) => handleFieldChange('gpuRenderer', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                </div>

                {/* Navigator & Platform */}
                <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3 md:col-span-2">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
                    <Globe className="w-4 h-4 text-purple-400" />
                    <h5 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                      Navigator, User-Agent & Geolocation Emulation
                    </h5>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="text-slate-400 block mb-1">Operating System</label>
                      <input
                        type="text"
                        value={activeFp.os}
                        onChange={(e) => handleFieldChange('os', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500 font-sans"
                      />
                    </div>

                    <div>
                      <label className="text-slate-400 block mb-1">navigator.platform</label>
                      <input
                        type="text"
                        value={activeFp.platform}
                        onChange={(e) => handleFieldChange('platform', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="text-slate-400 block mb-1">Timezone ID</label>
                      <input
                        type="text"
                        value={activeFp.timezone}
                        onChange={(e) => handleFieldChange('timezone', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500 font-mono"
                      />
                    </div>
                  </div>

                  <div className="text-xs">
                    <label className="text-slate-400 block mb-1">navigator.userAgent</label>
                    <textarea
                      rows={2}
                      value={activeFp.userAgent}
                      onChange={(e) => handleFieldChange('userAgent', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-750 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-purple-500 font-mono text-[11px] resize-none"
                    />
                  </div>
                </div>

                {/* Noise & Anti-Tracking Defenses */}
                <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3 md:col-span-2">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
                    <Shield className="w-4 h-4 text-purple-400" />
                    <h5 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                      Noise Injection & Anti-Fingerprint Defenses
                    </h5>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="flex items-center gap-2 p-3 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeFp.canvasNoiseApplied}
                        onChange={(e) => handleFieldChange('canvasNoiseApplied', e.target.checked)}
                        className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 bg-slate-800 border-slate-700"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-200">Canvas Noise Spoofing</div>
                        <div className="text-[11px] text-slate-400">Injects subtle pixel offsets</div>
                      </div>
                    </label>

                    <label className="flex items-center gap-2 p-3 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeFp.audioNoiseApplied}
                        onChange={(e) => handleFieldChange('audioNoiseApplied', e.target.checked)}
                        className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 bg-slate-800 border-slate-700"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-200">Web Audio API Noise</div>
                        <div className="text-[11px] text-slate-400">Micro-jitters audio frequency buffer</div>
                      </div>
                    </label>

                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-200">Touch Points</div>
                        <div className="text-[11px] text-slate-400">
                          {activeFp.touchPoints > 0 ? `${activeFp.touchPoints} Touch Points (Mobile/Tablet)` : '0 Touch Points (Desktop Mouse)'}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                        {activeFp.touchPoints}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'presets' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-200">Pre-Configured Device Profiles</h4>
                  <p className="text-xs text-slate-400">
                    Click any preset to apply its verified realistic footprint to Session #{activeSessionId}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {PRESET_FOOTPRINTS.map((preset) => (
                  <div
                    key={preset.id}
                    className="p-3.5 bg-slate-950/60 hover:bg-slate-950/90 border border-slate-800 hover:border-purple-500/50 rounded-xl transition flex flex-col justify-between gap-3 group"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                          {preset.touchPoints > 0 ? (
                            <Smartphone className="w-3.5 h-3.5 text-purple-400" />
                          ) : (
                            <Monitor className="w-3.5 h-3.5 text-blue-400" />
                          )}
                          {preset.os}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                          {preset.viewport.width}x{preset.viewport.height} ({preset.devicePixelRatio}x)
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-200 mb-1">{preset.browser}</div>
                      <div className="text-[11px] text-slate-400 font-mono truncate">
                        GPU: {preset.gpuRenderer}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono mt-1">
                        Cores: {preset.cpuCores} • RAM: {preset.ramGb}GB • Platform: {preset.platform}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => handleApplyPreset(preset)}
                        className="flex-1 py-1.5 px-3 bg-purple-950/60 hover:bg-purple-900/70 border border-purple-600/40 text-purple-200 font-semibold text-xs rounded-lg transition cursor-pointer"
                      >
                        Apply to Session #{activeSessionId}
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyFootprintToAll(preset)}
                        className="py-1.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-lg transition cursor-pointer"
                        title={`Apply this preset to all ${sessions.length} sessions`}
                      >
                        Apply to All {sessions.length}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'code' && (
            <div className="space-y-4">
              <div>
                <h4 className="text-sm font-bold text-slate-200">Playwright & Browser Injection Snippets</h4>
                <p className="text-xs text-slate-400">
                  Use these scripts to inject this exact browser footprint in real Playwright test suites or Chromium browser contexts.
                </p>
              </div>

              {/* Python Playwright */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                    <Code className="w-3.5 h-3.5 text-blue-400" />
                    <span>Python Playwright Context Setup</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(playwrightPython, 'py')}
                    className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded transition flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCode === 'py' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-slate-400" /> Copy Python
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-56">
                  {playwrightPython}
                </pre>
              </div>

              {/* JS Injection */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                    <Code className="w-3.5 h-3.5 text-amber-400" />
                    <span>Client-Side JS Navigator & WebGL Override Snippet</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(tamperJs, 'js')}
                    className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded transition flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCode === 'js' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-slate-400" /> Copy JS
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-56">
                  {tamperJs}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/90 flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse"></span>
            <span>{sessions.length} Sessions Active Footprint Diversity Enabled</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
