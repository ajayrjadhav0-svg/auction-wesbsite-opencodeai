import React, { useState, useEffect, useRef } from 'react';
import { X, Check, Trash2, Upload, Link2, Image as ImageIcon } from 'lucide-react';
import { Team } from '../../types';
import { compressImageFile } from '../../utils/imageUtils';
import { normalizePhotoValue } from '../../utils/photoUtils';

interface EditTeamModalProps {
  isOpen: boolean;
  team: Team | null;
  onClose: () => void;
  onSave: (teamId: string, updates: Partial<Team>) => Promise<boolean>;
  onDelete?: (teamId: string) => Promise<boolean>;
}

export const EditTeamModal: React.FC<EditTeamModalProps> = ({
  isOpen,
  team,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [color, setColor] = useState('#2563eb');
  const [logo, setLogo] = useState('');
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (team && isOpen) {
      setName(team.name || '');
      setShortCode(team.shortCode || '');
      setColor(team.color || '#2563eb');
      setLogo(team.logo || '');
      setLogoUrlInput('');
      setLogoError('');
      setIsUploadingLogo(false);
      setIsSubmitting(false);
    }
  }, [team, isOpen]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError('');
    if (!file.type.startsWith('image/')) {
      setLogoError('Please choose a valid image file (PNG, JPG, WebP, SVG).');
      return;
    }
    setIsUploadingLogo(true);
    try {
      const compressed = await compressImageFile(file, 300, 300, 0.88);
      setLogo(compressed);
    } catch {
      setLogoError('Could not process the selected image.');
    } finally {
      setIsUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyLogoUrl = () => {
    setLogoError('');
    const raw = logoUrlInput.trim();
    if (!raw) return;
    if (!/^https?:\/\//i.test(raw)) {
      setLogoError('Logo URL must start with http:// or https://');
      return;
    }
    const { photoUrl } = normalizePhotoValue(raw);
    setLogo(photoUrl || raw);
    setLogoUrlInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team || !name.trim()) return;
    setIsSubmitting(true);
    try {
      const ok = await onSave(team.id, {
        name: name.trim().toUpperCase(),
        shortCode: shortCode.trim().toUpperCase() || name.slice(0, 3).toUpperCase(),
        color,
        logo: logo.trim() || undefined,
      });
      if (ok) onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete || !team) return;
    if (window.confirm(`Are you sure you want to delete ${team.name}? Any assigned players will return to AVAILABLE pool.`)) {
      setIsSubmitting(true);
      try {
        const ok = await onDelete(team.id);
        if (ok) onClose();
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  if (!isOpen || !team) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            {logo ? (
              <div className="w-10 h-10 rounded-xl bg-white border border-white/20 overflow-hidden shrink-0 shadow-2xs">
                <img src={logo} alt="Team logo" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              </div>
            ) : (
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center font-['Outfit'] font-black text-sm text-white shadow-2xs shrink-0"
                style={{ backgroundColor: color }}
              >
                {shortCode || team.shortCode}
              </div>
            )}
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-indigo-400">
                FRANCHISE MANAGEMENT
              </span>
              <h3 className="font-['Outfit'] font-black text-lg text-white">
                Edit Franchise & Logo
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
              Franchise Team Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., MUMBAI TITANS"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-['Outfit'] font-bold text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none uppercase"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Short Code
              </label>
              <input
                type="text"
                maxLength={4}
                value={shortCode}
                onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                placeholder="e.g., MT"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-mono font-bold text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none uppercase"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Franchise Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-10 h-10 rounded-xl cursor-pointer border border-slate-200 p-1"
                />
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-mono text-xs uppercase"
                />
              </div>
            </div>
          </div>

          {/* Team Logo Upload / URL */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                <span>Team Logo (Optional)</span>
              </label>
              {logo && (
                <button
                  type="button"
                  onClick={() => {
                    setLogo('');
                    setLogoError('');
                  }}
                  className="text-[11px] text-rose-600 hover:underline font-bold flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs">
                {logo ? (
                  <img
                    src={logo}
                    alt="Team logo preview"
                    referrerPolicy="no-referrer"
                    onError={() => setLogoError('Logo URL could not be loaded as an image.')}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center font-['Outfit'] font-black text-sm text-white"
                    style={{ backgroundColor: color }}
                  >
                    {shortCode || team.shortCode}
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                  id="edit-team-logo-upload"
                />
                <label
                  htmlFor="edit-team-logo-upload"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer transition-colors shadow-2xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingLogo ? 'Processing...' : logo ? 'Change Logo' : 'Upload Team Logo'}</span>
                </label>

                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Link2 className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={logoUrlInput}
                      onChange={(e) => setLogoUrlInput(e.target.value)}
                      placeholder="Or paste image / Drive URL"
                      className="w-full pl-7 pr-2 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyLogoUrl}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 shrink-0"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </div>

            {logoError && (
              <p className="text-[11px] text-rose-600 font-semibold">{logoError}</p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            {onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={isSubmitting}
                className="p-2.5 rounded-xl text-rose-600 hover:bg-rose-50 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </button>
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isSubmitting || isUploadingLogo}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-['Outfit'] font-black text-xs shadow-sm flex items-center gap-1.5 transition-all"
              >
                <Check className="w-4 h-4" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
