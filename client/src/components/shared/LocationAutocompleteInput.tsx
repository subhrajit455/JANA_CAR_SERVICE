import { Bookmark, Loader2, MapPin, Search, X } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { SavedPlace } from '@/types/api.types';
import {
  haversineDistanceKm,
  type PlaceSuggestion,
  searchDynamicPlaces,
  tokenizeQuery,
} from '@/utils/geocoding';

interface LocationAutocompleteInputProps {
  label: string;
  value: string;
  placeholder?: string;
  savedPlaces?: SavedPlace[];
  headerExtra?: ReactNode;
  onChangeText: (value: string) => void;
  onSelectPlace: (place: { address: string; lat: number; lng: number }) => void;
  onCommitUnselected?: (value: string) => void;
}

export function LocationAutocompleteInput({
  label,
  value,
  placeholder,
  savedPlaces = [],
  headerExtra,
  onChangeText,
  onSelectPlace,
  onCommitUnselected,
}: LocationAutocompleteInputProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const justSelectedRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [remoteResults, setRemoteResults] = useState<PlaceSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const trimmed = value.trim();

  useEffect(() => {
    if (!open || trimmed.length < 2) {
      setRemoteResults([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      const results = await searchDynamicPlaces(trimmed, controller.signal);
      if (!controller.signal.aborted) {
        setRemoteResults(results);
        setIsSearching(false);
      }
    }, 280);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [trimmed, open]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setFocusedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const suggestions = useMemo<PlaceSuggestion[]>(() => {
    const tokens = tokenizeQuery(trimmed);

    const savedMatches: PlaceSuggestion[] = savedPlaces
      .filter((p) => {
        if (tokens.length === 0) return true;
        const haystack = `${p.label} ${p.address}`.toLowerCase();
        return tokens.every((t) => haystack.includes(t));
      })
      .slice(0, 3)
      .map((p) => ({
        id: `saved-${p._id}`,
        label: p.label,
        subtitle: p.address,
        address: p.address,
        lat: p.location.coordinates[1],
        lng: p.location.coordinates[0],
        source: 'saved',
      }));

    if (trimmed.length < 2) {
      return savedMatches;
    }

    const combined: PlaceSuggestion[] = [...savedMatches];

    for (const remote of remoteResults) {
      const alreadyExists = combined.some(
        (existing) =>
          existing.label.toLowerCase() === remote.label.toLowerCase() &&
          haversineDistanceKm(
            { lat: existing.lat, lng: existing.lng },
            { lat: remote.lat, lng: remote.lng },
          ) < 0.5,
      );
      if (!alreadyExists) {
        combined.push(remote);
      }
    }

    return combined.slice(0, 8);
  }, [trimmed, savedPlaces, remoteResults]);

  const handleChoose = (item: PlaceSuggestion) => {
    justSelectedRef.current = true;
    onChangeText(item.address);
    onSelectPlace({ address: item.address, lat: item.lat, lng: item.lng });
    setOpen(false);
    setFocusedIndex(-1);
  };

  return (
    <div ref={containerRef} className="relative space-y-0.5 sm:space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <label className="text-xs font-semibold text-[#14213D] sm:text-sm sm:font-medium">
          {label}
        </label>
        {headerExtra}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 sm:left-3 sm:h-4 sm:w-4" />
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => {
            justSelectedRef.current = false;
            setOpen(true);
          }}
          onBlur={() => {
            window.setTimeout(() => {
              setOpen(false);
              setFocusedIndex(-1);
              if (!justSelectedRef.current && onCommitUnselected) {
                onCommitUnselected(value);
              }
              justSelectedRef.current = false;
            }, 150);
          }}
          onChange={(e) => {
            justSelectedRef.current = false;
            onChangeText(e.target.value);
            setOpen(true);
            setFocusedIndex(-1);
          }}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              setOpen(true);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setFocusedIndex((prev) => (prev + 1 < suggestions.length ? prev + 1 : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setFocusedIndex((prev) => (prev - 1 >= 0 ? prev - 1 : suggestions.length - 1));
            } else if (e.key === 'Enter' && open && suggestions.length > 0) {
              e.preventDefault();
              const target = focusedIndex >= 0 ? suggestions[focusedIndex] : suggestions[0];
              if (target) handleChoose(target);
            } else if (e.key === 'Escape') {
              setOpen(false);
              setFocusedIndex(-1);
            }
          }}
          className="h-9 w-full rounded-[8px] border border-slate-300 bg-white pl-8 pr-8 text-xs text-[#14213D] outline-none transition focus:border-[#14213D] focus:ring-2 focus:ring-[#14213D]/15 sm:h-11 sm:pl-9 sm:pr-9 sm:text-sm"
        />

        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {isSearching && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          {value && (
            <button
              type="button"
              aria-label={`Clear ${label}`}
              onClick={() => {
                onChangeText('');
                setOpen(true);
                setFocusedIndex(-1);
              }}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {open && (suggestions.length > 0 || (trimmed.length >= 2 && isSearching)) && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-64 overflow-y-auto rounded-[8px] border border-slate-200 bg-white py-1 shadow-lg">
          {suggestions.map((item, index) => {
            const isActive = index === focusedIndex;
            return (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleChoose(item);
                }}
                className={`flex w-full items-start gap-2.5 px-3 py-2 text-left text-sm transition ${
                  isActive ? 'bg-[#F4B400]/20' : 'hover:bg-slate-50'
                }`}
              >
                {item.source === 'saved' ? (
                  <Bookmark className="mt-0.5 h-4 w-4 shrink-0 text-[#F4B400]" />
                ) : (
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#14213D]" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-[#14213D]">{item.label}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.pinCode && (
                        <span className="rounded bg-[#F6F7F9] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#14213D]">
                          {item.pinCode}
                        </span>
                      )}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        {item.source === 'saved' ? 'Saved' : item.source === 'postal' ? 'PIN' : 'Map'}
                      </span>
                    </div>
                  </div>
                  <p className="truncate text-xs text-slate-500">{item.subtitle}</p>
                </div>
              </button>
            );
          })}
          {suggestions.length === 0 && isSearching && (
            <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Searching places &amp; PIN codes...
            </div>
          )}
        </div>
      )}
    </div>
  );
}
