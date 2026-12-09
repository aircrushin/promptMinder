'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';

export default function NewTag() {
  const router = useRouter();
  const { t } = useLanguage();
  const [formData, setFormData] = useState({ name: '', isPublic: false });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const tp = t.newTagPage;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(`${data.error || tp.createError}${data.code ? ` (${data.code})` : ''}`);
      }
      router.push('/tags');
      router.refresh();
    } catch (err) {
      setError(err.message || tp.createError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-4">
      <h1 className="text-2xl font-bold mb-6">{tp.title}</h1>
      {error && <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4 dark:bg-red-950/30 dark:text-red-300">{error}</div>}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="name" className="text-sm font-medium leading-none">
            {tp.nameLabel}<span className="text-red-500 ml-1 dark:text-red-300">*</span>
          </label>
          <Input id="name" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder={tp.namePlaceholder} required />
        </div>
        <div className="flex justify-end space-x-4">
          <Button type="button" variant="outline" onClick={() => setShowCancelDialog(true)}>{tp.cancel}</Button>
          <Button type="submit" disabled={loading} className="bg-indigo-600 hover:bg-indigo-700 text-white">{loading ? tp.creating : tp.create}</Button>
        </div>
      </form>
      <Dialog open={showCancelDialog} onOpenChange={setShowCancelDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>{tp.cancelConfirmTitle}</DialogTitle></DialogHeader>
          <p className="py-2 text-sm text-muted-foreground">{tp.cancelConfirmMessage}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCancelDialog(false)}>{tp.continueEditing}</Button>
            <Button variant="destructive" onClick={() => { setShowCancelDialog(false); router.back(); }}>{tp.confirmCancel}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
