import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Laptop,
  Smartphone,
  Tablet,
  Globe,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { SessionData } from '../types';
import { SessionCard } from './SessionCard';

interface SessionGridProps {
  sessions: SessionData[];
  targetUrl?: string;
  onTakeScreenshot: (id: number) => void;
  onViewScreenshot: (session: SessionData) => void;
  onStopSession: (id: number) => void;
  onOpenLivePreview: (session: SessionData) => void;
  onAutoHealSession?: (id: number) => void;
  onOpenFootprint?: (session: SessionData) => void;
}

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

export const SessionGrid: React.FC<SessionGridProps> = ({
  sessions,
  targetUrl,
  onTakeScreenshot,
  onViewScreenshot,
  onStopSession,
  onOpenLivePreview,
  onAutoHealSession,
  onOpenFootprint,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [showAllFrames, setShowAllFrames] = useState<boolean>(false);
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      const query = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !query ||
        s.name.toLowerCase().includes(query) ||
        s.config.name.toLowerCase().includes(query) ||
        (s.assignedProxy && s.assignedProxy.toLowerCase().includes(query)) ||
        (s.finalUrl && s.finalUrl.toLowerCase().includes(query));

      let matchesStatus = true;
      if (statusFilter === 'RUNNING') {
        matchesStatus = s.status === 'RUNNING' || s.status === 'STARTING';
      } else if (statusFilter === 'LOADED') {
        matchesStatus = s.status === 'LOADED';
      } else if (statusFilter === 'REDIRECTED') {
        matchesStatus = s.isRedirected;
      } else if (statusFilter === 'FAILED') {
        matchesStatus = s.status === 'FAILED';
      } else if (statusFilter === 'STOPPED') {
        matchesStatus = s.status === 'STOPPED';
      }

      let matchesType = true;
      if (typeFilter !== 'ALL') {
        matchesType = s.config.type.toUpperCase() === typeFilter;
      }

      return matchesSearch && matchesStatus && matchesType;
    });
  }, [sessions, searchTerm, statusFilter, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / pageSize));

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, typeFilter, pageSize, sessions.length]);

  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredSessions.length);

  const visibleSessions = useMemo(() => {
    return filteredSessions.slice(startIndex, endIndex);
  }, [filteredSessions, startIndex, endIndex]);

  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('ALL');
    setTypeFilter('ALL');
    setCurrentPage(1);
  };

  const hasActiveFilters = searchTerm !== '' || statusFilter !== 'ALL' || typeFilter !== 'ALL';

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    for (let p = 1; p <= totalPages; p++) {
      pages.push(p);
    }
    return pages;
  }, [totalPages]);

  return (
    <div className="mb-6">
      {/* Header & Filter Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3 pb-2.5 border-b border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold tracking-wider uppercase text-slate-300 flex items-center gap-2">
            <span>Browser Testing Sessions ({filteredSessions.length} / {sessions.length})</span>
          </h2>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {filteredSessions.length > 0
              ? `Showing ${startIndex + 1}–${endIndex} · Page ${safePage}/${totalPages}`
              : 'No matching tabs'}
          </span>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Search box */}
          <div className="relative min-w-[170px] max-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search IP, profile..."
              className="w-full bg-slate-900 border border-slate-700/80 text-slate-200 text-xs rounded-lg pl-8 pr-2.5 py-1.5 focus:outline-none focus:border-blue-500 placeholder:text-slate-500"
            />
          </div>

          {/* Status Filter */}
          <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[11px]">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-2 py-1 rounded transition cursor-pointer font-medium ${
                statusFilter === 'ALL' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('RUNNING')}
              className={`px-2 py-1 rounded transition cursor-pointer font-medium ${
                statusFilter === 'RUNNING' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('LOADED')}
              className={`px-2 py-1 rounded transition cursor-pointer font-medium ${
                statusFilter === 'LOADED' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              200 OK
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('REDIRECTED')}
              className={`px-2 py-1 rounded transition cursor-pointer font-medium ${
                statusFilter === 'REDIRECTED' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Redirect
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('FAILED')}
              className={`px-2 py-1 rounded transition cursor-pointer font-medium ${
                statusFilter === 'FAILED' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Failed
            </button>
          </div>

          {/* Device Type Chips */}
          <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[11px]">
            <button
              type="button"
              onClick={() => setTypeFilter('ALL')}
              className={`px-2 py-1 rounded transition cursor-pointer font-medium ${
                typeFilter === 'ALL' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="All device types"
            >
              Devices
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('DESKTOP')}
              className={`px-2 py-1 rounded transition cursor-pointer font-medium flex items-center gap-1 ${
                typeFilter === 'DESKTOP' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Desktop profiles"
            >
              <Laptop className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('MOBILE')}
              className={`px-2 py-1 rounded transition cursor-pointer font-medium flex items-center gap-1 ${
                typeFilter === 'MOBILE' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Mobile profiles"
            >
              <Smartphone className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('TABLET')}
              className={`px-2 py-1 rounded transition cursor-pointer font-medium flex items-center gap-1 ${
                typeFilter === 'TABLET' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Tablet profiles"
            >
              <Tablet className="w-3 h-3" />
            </button>
          </div>

          {/* Tabs Per Page Selector (Default 10 tabs per batch) */}
          <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[11px]">
            {PAGE_SIZE_OPTIONS.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setPageSize(size)}
                className={`px-2 py-1 rounded transition cursor-pointer font-mono font-semibold ${
                  pageSize === size
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title={`Show ${size} tabs per page`}
              >
                {size === 100 ? 'All 100' : `${size} Tabs`}
              </button>
            ))}
          </div>

          {/* Toggle Live Frames for Current Page */}
          <button
            type="button"
            onClick={() => setShowAllFrames((prev) => !prev)}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              showAllFrames
                ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-bold shadow-sm'
                : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-cyan-500/30'
            }`}
            title="Show or hide embedded interactive live web view inside cards on this page"
          >
            <Globe className={`w-3.5 h-3.5 ${showAllFrames ? 'text-slate-950' : 'text-cyan-400'}`} />
            <span>{showAllFrames ? 'Hide Page Frames' : `Show Live Frames (${visibleSessions.length})`}</span>
          </button>

          {/* Clear Filters */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition cursor-pointer"
              title="Reset all filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Top Batch / Page Switcher (e.g. 10 Pages × 10 Tabs = 100 Tabs) */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-3 py-2 bg-slate-900/70 border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            Batch <span className="text-slate-100 font-bold">{safePage}</span> of{' '}
            <span className="text-slate-100 font-bold">{totalPages}</span>{' '}
            <span className="text-slate-500">
              (Tabs {String(startIndex + 1).padStart(2, '0')}–{String(endIndex).padStart(2, '0')})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs flex items-center gap-1 transition cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>

            {pageNumbers.map((page) => {
              const rangeStart = (page - 1) * pageSize + 1;
              const rangeEnd = Math.min(page * pageSize, filteredSessions.length);
              return (
                <button
                  key={page}
                  type="button"
                  onClick={() => setCurrentPage(page)}
                  className={`px-2 py-1 rounded text-xs font-mono tabular-nums transition cursor-pointer ${
                    page === safePage
                      ? 'bg-blue-600 text-white font-bold'
                      : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300'
                  }`}
                  title={`Tabs ${rangeStart} to ${rangeEnd}`}
                >
                  {rangeStart}-{rangeEnd}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs flex items-center gap-1 transition cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Grid of Sessions */}
      {visibleSessions.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3.5">
          {visibleSessions.map((session) => (
            <SessionCard
              key={session.id}
              session={session}
              targetUrl={targetUrl}
              forceShowFrame={showAllFrames ? true : undefined}
              onTakeScreenshot={onTakeScreenshot}
              onViewScreenshot={onViewScreenshot}
              onStopSession={onStopSession}
              onOpenLivePreview={onOpenLivePreview}
              onAutoHealSession={onAutoHealSession}
              onOpenFootprint={onOpenFootprint}
            />
          ))}
        </div>
      ) : (
        <div className="p-8 text-center bg-slate-900/50 border border-slate-800 rounded-xl space-y-2">
          <p className="text-slate-400 text-sm font-semibold">No sessions match your filter criteria.</p>
          <button
            type="button"
            onClick={resetFilters}
            className="px-3 py-1.5 bg-blue-600/20 text-blue-300 border border-blue-500/30 rounded-lg text-xs font-semibold hover:bg-blue-600/30 transition cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Bottom Pagination Bar when > 1 page */}
      {totalPages > 1 && visibleSessions.length > 0 && (
        <div className="flex items-center justify-between gap-2 mt-3.5 pt-2.5 border-t border-slate-800/80">
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            Page {safePage} / {totalPages} · Showing {visibleSessions.length} of {filteredSessions.length} tabs
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous {pageSize}</span>
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
            >
              <span>Next {pageSize}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
