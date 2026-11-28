import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  Plus,
  Edit3,
  Trash2,
  Upload,
  X,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Users,
  Sparkles,
  ImageIcon
} from 'lucide-react';
import { ChurchEvent } from '../../types';
import { ChurchDataStore } from '../../services/churchDataStore';
import { CHURCH_INFO } from '../../services/churchInfo';
import { formatEventDateParts, sortChurchEvents, isEventPast } from '../../utils/eventFormat';

const EVENT_CATEGORIES = [
  'Special Church Events',
  'Sunday Worship Service',
  'Youth Service',
  'Bible Study',
  'Prayer Meeting',
  'Fellowship',
  'Outreach',
  'Discipleship'
];

const PRESET_EVENT_COVERS = [
  { label: 'Church Service Banner', url: '/images/church-service-banner.png' },
  { label: 'Worship Poster', url: '/images/worship_service_poster.jpg' },
  { label: 'Theology & Discipleship', url: '/images/theology_class_poster.png' },
  { label: 'Weekly Schedules', url: '/images/weekly-schedules-banner.png' },
  { label: 'Sanctuary Cross', url: '/images/hero_cross.jpg' }
];

const DEFAULT_LOCATION = CHURCH_INFO.address || '2nd Flr. B15 L39 MVillar Avenue Ph2 Central Camella Springville, Molino 3, Bacoor City, Cavite';

interface AdminEventsManagerProps {
  organizerDefault?: string;
}

export const AdminEventsManager: React.FC<AdminEventsManagerProps> = ({
  organizerDefault = 'Beholding Jesus Church'
}) => {
  const [events, setEvents] = useState<ChurchEvent[]>(() => sortChurchEvents(ChurchDataStore.getEvents()));
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ChurchEvent | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Form states
  const [editingEvent, setEditingEvent] = useState<ChurchEvent | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(EVENT_CATEGORIES[0]);
  const [dateMode, setDateMode] = useState<'calendar' | 'custom'>('calendar');
  const [dateValue, setDateValue] = useState('');
  const [startTime, setStartTime] = useState('9:00 AM');
  const [endTime, setEndTime] = useState('12:00 PM');
  const [location, setLocation] = useState(DEFAULT_LOCATION);
  const [organizerName, setOrganizerName] = useState(organizerDefault);
  const [description, setDescription] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [capacity, setCapacity] = useState<number>(150);
  const [requiresRegistration, setRequiresRegistration] = useState<boolean>(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, 4000);
  };

  const refreshEvents = async (force = true) => {
    setSyncing(true);
    try {
      const fresh = await ChurchDataStore.fetchEventsFromCloud(force);
      setEvents(sortChurchEvents(fresh));
    } catch {
      setEvents(sortChurchEvents(ChurchDataStore.getEvents()));
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    refreshEvents(true);
    const unsub = ChurchDataStore.subscribeToEvents((fresh) => {
      setEvents(sortChurchEvents(fresh));
    });
    return () => unsub();
  }, []);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter(ev => {
      const matchesCat = categoryFilter === 'all' || (ev.category || '') === categoryFilter;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        (ev.title || '').toLowerCase().includes(q) ||
        (ev.description || '').toLowerCase().includes(q) ||
        (ev.location || '').toLowerCase().includes(q) ||
        (ev.category || '').toLowerCase().includes(q) ||
        (ev.organizerName || '').toLowerCase().includes(q)
      );
    });
  }, [events, searchQuery, categoryFilter]);

  const openCreateModal = () => {
    const nextSunday = (() => {
      const d = new Date();
      const diff = (7 - d.getDay()) % 7 || 7;
      d.setDate(d.getDate() + diff);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();

    setEditingEvent(null);
    setTitle('');
    setCategory('Special Church Events');
    setDateMode('calendar');
    setDateValue(nextSunday);
    setStartTime('9:00 AM');
    setEndTime('12:00 PM');
    setLocation(DEFAULT_LOCATION);
    setOrganizerName(organizerDefault);
    setDescription('');
    setCoverImage('/images/church-service-banner.png');
    setCapacity(150);
    setRequiresRegistration(true);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (ev: ChurchEvent) => {
    const isIso = /^\d{4}-\d{2}-\d{2}$/.test((ev.date || '').trim());
    setEditingEvent(ev);
    setTitle(ev.title || '');
    setCategory(ev.category || 'Special Church Events');
    setDateMode(isIso ? 'calendar' : 'custom');
    setDateValue(ev.date || '');
    setStartTime(ev.startTime || '9:00 AM');
    setEndTime(ev.endTime || '12:00 PM');
    setLocation(ev.location || DEFAULT_LOCATION);
    setOrganizerName(ev.organizerName || organizerDefault);
    setDescription(ev.description || '');
    setCoverImage(ev.coverImage || ev.image || '');
    setCapacity(typeof ev.capacity === 'number' ? ev.capacity : 150);
    setRequiresRegistration(ev.requiresRegistration ?? true);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Please select a valid image file (PNG, JPG, or WEBP).');
      return;
    }
    setUploadingImage(true);
    setFormError(null);
    try {
      const url = await ChurchDataStore.uploadEventCoverPhoto(file);
      if (url) {
        setCoverImage(url);
      }
    } catch (err: any) {
      setFormError(err?.message || 'Failed to process selected image.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Please enter an event title.');
      return;
    }
    if (!dateValue.trim()) {
      setFormError('Please choose or enter an event date.');
      return;
    }
    if (!location.trim()) {
      setFormError('Please enter an event location.');
      return;
    }
    if (!description.trim()) {
      setFormError('Please enter an event description.');
      return;
    }

    setSaving(true);
    setFormError(null);

    const payload: ChurchEvent = {
      id: editingEvent?.id || `event-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      description: description.trim(),
      date: dateValue.trim(),
      startTime: startTime.trim() || '9:00 AM',
      endTime: endTime.trim() || '12:00 PM',
      location: location.trim(),
      category: category.trim() || 'Special Church Events',
      coverImage: coverImage.trim() || undefined,
      organizerName: organizerName.trim() || organizerDefault,
      capacity: Math.max(1, Number(capacity) || 100),
      attendeesCount: editingEvent?.attendeesCount ?? 0,
      registeredUserIds: editingEvent?.registeredUserIds || [],
      requiresRegistration
    };

    const res = await ChurchDataStore.saveEventAsync(payload);
    setSaving(false);

    if (!res.success) {
      setFormError(res.error || 'Unable to save upcoming event. Please try again.');
      return;
    }

    setEvents(sortChurchEvents(ChurchDataStore.getEvents()));
    setIsModalOpen(false);
    showToast(
      'success',
      editingEvent ? `Updated "${payload.title}" on the website.` : `Published "${payload.title}" to Upcoming Events!`
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await ChurchDataStore.deleteEventAsync(deleteTarget.id);
    setDeleting(false);

    if (!res.success) {
      showToast('error', res.error || 'Failed to remove event.');
      setDeleteTarget(null);
      return;
    }

    setEvents(sortChurchEvents(ChurchDataStore.getEvents()));
    showToast('success', `Removed "${deleteTarget.title}" from Upcoming Events.`);
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-7 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9E7634] dark:text-[#DDA74F]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Website & Church Calendar CMS</span>
          </div>
          <h2 className="font-serif font-bold text-xl sm:text-2xl text-slate-900 dark:text-white">
            Upcoming Events Manager
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Upload event posters, edit dates, times, venues, and descriptions — changes appear live on the public website.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={() => refreshEvents(true)}
            disabled={syncing}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Refresh'}</span>
          </button>

          <button
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#DDA74F] via-[#F4C978] to-[#DDA74F] hover:brightness-105 text-slate-950 font-bold text-xs shadow-md flex items-center gap-1.5 transition cursor-pointer active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Upload Upcoming Event</span>
          </button>
        </div>
      </div>

      {/* Inline Toast */}
      {toast && (
        <div
          className={`p-3.5 px-4 rounded-2xl border flex items-center gap-2.5 text-xs font-semibold shadow-sm ${
            toast.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search events by title, description, location..."
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
        >
          <option value="all">All Categories ({events.length})</option>
          {EVENT_CATEGORIES.map(cat => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
      </div>

      {/* Event List */}
      {loading && events.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-12 text-center space-y-2">
          <RefreshCw className="w-6 h-6 text-[#DDA74F] animate-spin mx-auto" />
          <div className="text-xs text-slate-500">Loading church upcoming events...</div>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center space-y-3">
          <Calendar className="w-10 h-10 text-[#DDA74F]/70 mx-auto" />
          <h3 className="font-serif font-bold text-lg text-slate-900 dark:text-white">
            {events.length === 0 ? 'No Upcoming Events Published Yet' : 'No Matching Events Found'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {events.length === 0
              ? 'Upload your first church gathering, youth encounter, baptism, or special celebration so visitors see it on the website.'
              : 'Try clearing your search or category filter.'}
          </p>
          {events.length === 0 && (
            <button
              onClick={openCreateModal}
              className="mt-1 px-5 py-2.5 rounded-xl bg-[#DDA74F] text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer hover:brightness-105 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Upload First Event</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredEvents.map(ev => {
            const dp = formatEventDateParts(ev.date);
            const past = isEventPast(ev.date);
            const hasCover = Boolean(ev.coverImage || ev.image);
            return (
              <div
                key={ev.id}
                className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-card overflow-hidden flex flex-col justify-between transition hover:border-[#DDA74F]/50"
              >
                <div>
                  {/* Cover Poster */}
                  <div className="relative aspect-[16/9] bg-gradient-to-br from-[#1C1712] via-[#271F17] to-[#12100E] overflow-hidden">
                    {hasCover ? (
                      <img
                        src={ev.coverImage || ev.image}
                        alt={ev.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-[#DDA74F]/40 gap-1.5">
                        <ImageIcon className="w-8 h-8" />
                        <span className="text-[10px] uppercase tracking-widest font-semibold">No Poster Uploaded</span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />

                    {/* Top Badges */}
                    <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[#F4C978] text-[10px] font-bold uppercase tracking-wider truncate max-w-[70%]">
                        {ev.category || 'Special Event'}
                      </span>

                      <div className="px-2.5 py-1 rounded-xl bg-white/95 text-slate-950 text-center shadow-md shrink-0 leading-tight">
                        <div className="text-[9px] font-black uppercase tracking-wider text-[#9E7634]">{dp.monthShort}</div>
                        <div className="text-sm font-serif font-black">{dp.dayLabel}</div>
                      </div>
                    </div>

                    {past && (
                      <span className="absolute bottom-2.5 left-3 px-2 py-0.5 rounded-md bg-amber-500/90 text-slate-950 text-[10px] font-bold uppercase">
                        Past Date
                      </span>
                    )}
                  </div>

                  {/* Body */}
                  <div className="p-5 space-y-3">
                    <h3 className="font-serif font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-snug line-clamp-2">
                      {ev.title}
                    </h3>

                    <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-[#DDA74F] shrink-0" />
                        <span className="font-semibold truncate">{dp.fullLabel}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-[#DDA74F] shrink-0" />
                        <span className="truncate">{ev.startTime || '9:00 AM'}{ev.endTime ? ` – ${ev.endTime}` : ''}</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <MapPin className="w-3.5 h-3.5 text-[#DDA74F] shrink-0 mt-0.5" />
                        <span className="line-clamp-1">{ev.location}</span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-3">
                      {ev.description}
                    </p>
                  </div>
                </div>

                {/* Footer Controls */}
                <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Users className="w-3.5 h-3.5 text-[#DDA74F]" />
                    <span>{ev.capacity ? `Cap ${ev.capacity}` : 'Open'}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openEditModal(ev)}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#DDA74F] text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#DDA74F]" />
                      <span>Edit</span>
                    </button>

                    <button
                      onClick={() => setDeleteTarget(ev)}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-300 font-semibold text-xs flex items-center gap-1 transition cursor-pointer"
                      aria-label={`Delete ${ev.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT UPCOMING EVENT MODAL */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setIsModalOpen(false);
          }}
        >
          <div className="w-full sm:max-w-2xl max-h-[92dvh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-serif font-bold text-lg text-slate-900 dark:text-white">
                  {editingEvent ? 'Edit Upcoming Event' : 'Upload Upcoming Event'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Updates publish directly to the Beholding Jesus Church website & calendar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !saving && setIsModalOpen(false)}
                className="p-2 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Form */}
            <form onSubmit={handleSave} className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Cover Image Upload & Preview */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Event Poster / Cover Image
                </label>

                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 overflow-hidden">
                  {coverImage ? (
                    <div className="relative aspect-[16/9] max-h-52 w-full bg-slate-950">
                      <img src={coverImage} alt="Event cover preview" className="w-full h-full object-cover" />
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 rounded-lg bg-black/75 hover:bg-black text-white text-[11px] font-semibold backdrop-blur-sm cursor-pointer"
                        >
                          Change Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => setCoverImage('')}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingImage}
                      className="w-full py-7 px-4 flex flex-col items-center justify-center gap-2 text-center hover:bg-slate-100/70 dark:hover:bg-slate-800/70 transition cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#DDA74F]/15 text-[#DDA74F] flex items-center justify-center">
                        <Upload className="w-5 h-5" />
                      </div>
                      <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        {uploadingImage ? 'Uploading & optimizing photo...' : 'Click to upload event poster (JPG, PNG, WEBP)'}
                      </div>
                      <div className="text-[11px] text-slate-400">Or pick a church preset below</div>
                    </button>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />

                {/* Presets + Image URL */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {PRESET_EVENT_COVERS.map(preset => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setCoverImage(preset.url)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border transition cursor-pointer ${
                        coverImage === preset.url
                          ? 'border-[#DDA74F] bg-[#DDA74F]/15 text-[#9E7634] dark:text-[#DDA74F]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-400'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Event Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Water Baptism & Holy Consecration Sunday"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                />
              </div>

              {/* Category + Organizer */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                  >
                    {EVENT_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Host / Ministry Organizer
                  </label>
                  <input
                    type="text"
                    value={organizerName}
                    onChange={(e) => setOrganizerName(e.target.value)}
                    placeholder="e.g. Beholding Jesus Church"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                  />
                </div>
              </div>

              {/* Date + Times */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Date *
                    </label>
                    <button
                      type="button"
                      onClick={() => setDateMode(m => (m === 'calendar' ? 'custom' : 'calendar'))}
                      className="text-[10px] font-semibold text-[#9E7634] dark:text-[#DDA74F] hover:underline cursor-pointer"
                    >
                      {dateMode === 'calendar' ? 'Custom text' : 'Calendar date'}
                    </button>
                  </div>
                  {dateMode === 'calendar' ? (
                    <input
                      type="date"
                      value={/^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? dateValue : ''}
                      onChange={(e) => setDateValue(e.target.value)}
                      required
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                    />
                  ) : (
                    <input
                      type="text"
                      value={dateValue}
                      onChange={(e) => setDateValue(e.target.value)}
                      placeholder="e.g. First Sunday Monthly"
                      required
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Start Time
                  </label>
                  <input
                    type="text"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    placeholder="9:00 AM"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    End Time
                  </label>
                  <input
                    type="text"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    placeholder="12:00 PM"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                  />
                </div>
              </div>

              {/* Location */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Venue / Location *
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Main Sanctuary, Molino 3, Bacoor City, Cavite"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Event Description *
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the upcoming gathering, what attendees can expect, dress note, scripture theme..."
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40 leading-relaxed"
                />
              </div>

              {/* Capacity + Registration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Estimated Capacity
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={capacity}
                    onChange={(e) => setCapacity(parseInt(e.target.value, 10) || 100)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                  />
                </div>

                <label className="flex items-center gap-2.5 pt-4 sm:pt-5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={requiresRegistration}
                    onChange={(e) => setRequiresRegistration(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#DDA74F]"
                  />
                  <span>Show Registration / RSVP Inquiry CTA</span>
                </label>
              </div>

              {/* Sticky Modal Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => !saving && setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImage}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#DDA74F] via-[#F4C978] to-[#DDA74F] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 transition cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving Event...' : editingEvent ? 'Save Changes' : 'Publish Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <h3 className="font-serif font-bold text-lg text-slate-900 dark:text-white">
              Remove Upcoming Event?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              This will permanently remove <span className="font-bold text-slate-900 dark:text-white">&ldquo;{deleteTarget.title}&rdquo;</span> from the church website and event calendar.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Event'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
