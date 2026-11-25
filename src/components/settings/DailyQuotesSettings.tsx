'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  Plus, Trash2, Edit2, CheckCircle, XCircle, Quote, RefreshCw, Play, X
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import MangoCheckInCelebration from '@/components/dashboard/MangoCheckInCelebration';

interface QuoteItem {
  id: string;
  text: string;
  author: string | null;
  isActive: boolean;
  createdAt: string;
}

interface DailyQuotesSettingsProps {
  currentUserName?: string;
}

export default function DailyQuotesSettings({
  currentUserName = 'Team Member',
}: DailyQuotesSettingsProps) {
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showCelebrationPreview, setShowCelebrationPreview] = useState(false);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<QuoteItem | null>(null);
  const [formData, setFormData] = useState({
    text: '',
    author: 'Mango Tree Technology',
    isActive: true,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadQuotes = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch('/api/quotes');
      if (res.ok) {
        const data = await res.json();
        setQuotes(data.quotes || []);
      }
    } catch (err) {
      console.error('Failed to load quotes:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isCurrent = true;
    fetch('/api/quotes')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isCurrent && data?.quotes) {
          setQuotes(data.quotes);
        }
      })
      .catch((err) => {
        console.error('Failed to load quotes:', err);
      })
      .finally(() => {
        if (isCurrent) {
          setIsLoading(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  const handleOpenAddModal = () => {
    setEditingQuote(null);
    setFormData({
      text: '',
      author: 'Mango Tree Technology',
      isActive: true,
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (q: QuoteItem) => {
    setEditingQuote(q);
    setFormData({
      text: q.text,
      author: q.author || 'Mango Tree Technology',
      isActive: q.isActive,
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.text.trim()) {
      alert('Please enter a quote text.');
      return;
    }

    try {
      setIsSubmitting(true);
      if (editingQuote) {
        // Update existing
        const res = await fetch('/api/quotes', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingQuote.id,
            ...formData,
            author: 'Mango Tree Technology',
          }),
        });
        if (!res.ok) throw new Error('Failed to update quote');
      } else {
        // Create new
        const res = await fetch('/api/quotes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...formData,
            author: 'Mango Tree Technology',
          }),
        });
        if (!res.ok) throw new Error('Failed to create quote');
      }

      setIsModalOpen(false);
      loadQuotes();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error saving quote';
      alert(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (q: QuoteItem) => {
    try {
      const res = await fetch('/api/quotes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: q.id,
          isActive: !q.isActive,
        }),
      });
      if (res.ok) {
        setQuotes((prev) =>
          prev.map((item) => (item.id === q.id ? { ...item, isActive: !item.isActive } : item))
        );
      }
    } catch (err) {
      console.error('Error toggling active status:', err);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this quote?')) return;
    try {
      const res = await fetch(`/api/quotes?id=${id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setQuotes((prev) => prev.filter((item) => item.id !== id));
      }
    } catch (err) {
      console.error('Error deleting quote:', err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header card */}
      <Card className="glass-card-static border-0 rounded-2xl overflow-hidden shadow-sm">
        <CardHeader className="border-b border-white/20 bg-transparent pb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <CardTitle className="text-xl flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-amber-100 text-amber-700">
                <Quote className="h-5 w-5" />
              </span>
              <span>Daily Check-In Quotes</span>
            </CardTitle>
            <p className="text-xs text-gray-500 mt-1">
              Manage the motivational quotes displayed during the check-in mango burst celebration.
              Both Super Admin and Data Analyst share these quotes.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Test Celebration Button */}
            <button
              type="button"
              onClick={() => setShowCelebrationPreview(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300/80 text-xs font-bold transition-all shadow-2xs hover:scale-105 cursor-pointer"
              title="Test the check-in mango burst celebration"
            >
              <Play className="h-3.5 w-3.5 text-amber-600 fill-amber-600" />
              <span>Preview Animation 🥭</span>
            </button>

            {/* Add New Quote */}
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white text-xs font-bold transition-all shadow-md shadow-amber-500/20 hover:scale-105 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Quote</span>
            </button>
          </div>
        </CardHeader>

        <CardContent className="p-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-12 gap-3 text-gray-500 text-sm">
              <RefreshCw className="h-5 w-5 animate-spin text-amber-600" />
              <span>Loading quotes...</span>
            </div>
          ) : quotes.length === 0 ? (
            <div className="text-center py-12 bg-white/40 rounded-2xl border border-dashed border-gray-300">
              <Quote className="h-10 w-10 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-gray-600">No quotes added yet</p>
              <p className="text-xs text-gray-400 mt-1">Click &quot;Add Quote&quot; above to create your first check-in quote.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {quotes.map((q) => (
                <div
                  key={q.id}
                  className={`p-5 rounded-2xl border transition-all ${
                    q.isActive
                      ? 'bg-white/80 border-amber-200/90 shadow-2xs hover:shadow-md'
                      : 'bg-gray-50/70 border-gray-200 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <Quote className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                    
                    <div className="flex items-center gap-1.5">
                      {/* Active toggle */}
                      <button
                        type="button"
                        onClick={() => handleToggleActive(q)}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                          q.isActive
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-gray-200 text-gray-600 border border-gray-300'
                        }`}
                        title="Click to toggle active status"
                      >
                        {q.isActive ? (
                          <>
                            <CheckCircle className="h-3 w-3 text-emerald-600" />
                            <span>Active</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3 w-3 text-gray-500" />
                            <span>Inactive</span>
                          </>
                        )}
                      </button>

                      {/* Edit */}
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(q)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-amber-700 hover:bg-amber-100/60 transition-colors cursor-pointer"
                        title="Edit quote"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>

                      {/* Delete */}
                      <button
                        type="button"
                        onClick={() => handleDelete(q.id)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Delete quote"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm font-serif italic text-gray-800 leading-relaxed font-medium">
                    &ldquo;{q.text}&rdquo;
                  </p>

                  <p className="text-xs font-bold text-amber-800 mt-2.5 tracking-wide">
                    — Mango Tree Technology
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Quote Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="relative w-full max-w-md p-6 rounded-3xl bg-white shadow-2xl border border-amber-200 animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>

            <h3 className="text-lg font-black text-gray-900 mb-1 flex items-center gap-2">
              <Quote className="h-5 w-5 text-amber-600" />
              <span>{editingQuote ? 'Edit Quote' : 'Add New Daily Quote'}</span>
            </h3>
            <p className="text-xs text-gray-500 mb-4">
              This quote will appear randomly in the check-in celebration popup.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Quote Text *</label>
                <textarea
                  required
                  rows={4}
                  value={formData.text}
                  onChange={(e) => setFormData({ ...formData, text: e.target.value })}
                  placeholder="Enter an inspiring daily quote for the team..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Author / Source</label>
                <input
                  type="text"
                  disabled
                  readOnly
                  value="Mango Tree Technology"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-gray-700 text-sm font-semibold select-none cursor-not-allowed"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isActiveToggle"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                />
                <label htmlFor="isActiveToggle" className="text-xs font-semibold text-gray-700 cursor-pointer">
                  Active (show in daily check-in pool)
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 transition-colors"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-md shadow-amber-600/30 transition-all hover:scale-105 disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving...' : editingQuote ? 'Update Quote' : 'Create Quote'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {showCelebrationPreview && (
        <MangoCheckInCelebration
          userName={currentUserName}
          onClose={() => setShowCelebrationPreview(false)}
        />
      )}
    </div>
  );
}
