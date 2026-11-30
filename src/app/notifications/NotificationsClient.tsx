'use client';

import { useState, useRef, useEffect } from 'react';
import { format, isToday } from 'date-fns';
import { 
  Inbox, 
  Send, 
  Star, 
  PenSquare, 
  ArrowLeft, 
  Trash2, 
  Check, 
  RefreshCw, 
  Mail, 
  Search,
  Reply,
  X,
  AlertCircle,
  Paperclip,
  FileText,
  FileSpreadsheet,
  FileArchive,
  Download,
  Eye,
  Loader2
} from 'lucide-react';
import { Button } from '@/components/ui/button';

function formatFileSize(bytes?: number | null) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderMailBody(message: string) {
  if (!message) return null;
  const lines = message.split('\n');
  let headerIdx = -1;

  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i];
    const nextLine = lines[i + 1];
    if (line.includes('|') && nextLine.includes('-') && /^[\s|\-]+$/.test(nextLine)) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    return <div className="whitespace-pre-wrap">{message}</div>;
  }

  const headers = lines[headerIdx].split('|').map((h) => h.trim());
  const rows: string[][] = [];
  let rowIdx = headerIdx + 2;
  while (rowIdx < lines.length && lines[rowIdx].includes('|')) {
    rows.push(lines[rowIdx].split('|').map((cell) => cell.trim()));
    rowIdx++;
  }

  const beforeText = lines.slice(0, headerIdx).join('\n').trimEnd();
  const afterText = lines.slice(rowIdx).join('\n').trimStart();

  return (
    <div className="space-y-4">
      {beforeText && <div className="whitespace-pre-wrap">{beforeText}</div>}
      <div className="overflow-x-auto rounded-xl border border-amber-200/90 bg-white shadow-xs max-w-2xl">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-amber-50/90 border-b border-amber-200/80 text-amber-950">
              {headers.map((header, idx) => (
                <th
                  key={`${header}-${idx}`}
                  className={idx === 0 ? 'py-2.5 px-3.5 font-extrabold w-20 text-center' : 'py-2.5 px-4 font-extrabold'}
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row, rIdx) => (
              <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-gray-50/50 hover:bg-amber-50/30' : 'hover:bg-amber-50/30'}>
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className={
                      cIdx === 0
                        ? 'py-2.5 px-3.5 text-center font-bold text-gray-600'
                        : cIdx === 1
                          ? 'py-2.5 px-4 font-semibold text-gray-900'
                          : 'py-2.5 px-4 font-medium text-amber-800'
                    }
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {afterText && <div className="whitespace-pre-wrap">{afterText}</div>}
    </div>
  );
}

function getDocumentIcon(fileName?: string | null) {
  const ext = fileName?.split('.').pop()?.toLowerCase();
  if (['xls', 'xlsx', 'csv'].includes(ext || '')) {
    return <FileSpreadsheet className="h-5 w-5 text-emerald-600 shrink-0" />;
  }
  if (['doc', 'docx', 'txt'].includes(ext || '')) {
    return <FileText className="h-5 w-5 text-blue-600 shrink-0" />;
  }
  if (['zip', 'rar', '7z'].includes(ext || '')) {
    return <FileArchive className="h-5 w-5 text-amber-600 shrink-0" />;
  }
  return <FileText className="h-5 w-5 text-rose-600 shrink-0" />;
}

export default function NotificationsClient({ 
  initialInbox = [], 
  initialSent = [], 
  recipients = [],
  currentUserId,
  currentUserName,
}: { 
  initialInbox: any[]; 
  initialSent: any[]; 
  recipients: any[];
  userRole?: string; 
  currentUserId: string;
  currentUserName?: string;
}) {
  // Navigation tabs
  const [activeTab, setActiveTab] = useState<'inbox' | 'starred' | 'sent'>('inbox');
  const [selectedMail, setSelectedMail] = useState<any | null>(null);

  // Data states
  const [inboxList, setInboxList] = useState<any[]>(initialInbox);
  const [sentList, setSentList] = useState<any[]>(initialSent);
  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Compose Modal Multi-recipient & CC state
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [toRecipients, setToRecipients] = useState<any[]>([]);
  const [toInput, setToInput] = useState('');
  const [showToSuggestions, setShowToSuggestions] = useState(false);
  const [isBroadcast, setIsBroadcast] = useState(false);

  // CC state
  const [showCcField, setShowCcField] = useState(false);
  const [ccRecipients, setCcRecipients] = useState<any[]>([]);
  const [ccInput, setCcInput] = useState('');
  const [showCcSuggestions, setShowCcSuggestions] = useState(false);

  const toInputRef = useRef<HTMLInputElement>(null);
  const ccInputRef = useRef<HTMLInputElement>(null);
  const toContainerRef = useRef<HTMLDivElement>(null);
  const ccContainerRef = useRef<HTMLDivElement>(null);

  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [composeError, setComposeError] = useState('');

  // Attachment state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewModalImage, setPreviewModalImage] = useState<string | null>(null);

  // Thread messages & Inline Reply state (Gmail style conversation threading)
  const [threadMessages, setThreadMessages] = useState<any[]>([]);
  const [isLoadingThread, setIsLoadingThread] = useState(false);
  const [isReplyExpanded, setIsReplyExpanded] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyFile, setReplyFile] = useState<File | null>(null);
  const [replyFilePreview, setReplyFilePreview] = useState<string | null>(null);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [showReplyCc, setShowReplyCc] = useState(false);
  const [replyCcRecipients, setReplyCcRecipients] = useState<any[]>([]);
  const [replyCcInput, setReplyCcInput] = useState('');
  const [showReplyCcSuggestions, setShowReplyCcSuggestions] = useState(false);

  const replyFileInputRef = useRef<HTMLInputElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const replyCcContainerRef = useRef<HTMLDivElement>(null);
  const threadBottomRef = useRef<HTMLDivElement>(null);

  // Close suggestions on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (toContainerRef.current && !toContainerRef.current.contains(e.target as Node)) {
        setShowToSuggestions(false);
      }
      if (ccContainerRef.current && !ccContainerRef.current.contains(e.target as Node)) {
        setShowCcSuggestions(false);
      }
      if (replyCcContainerRef.current && !replyCcContainerRef.current.contains(e.target as Node)) {
        setShowReplyCcSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filtered recipients for TO
  const filteredToRecipients = recipients.filter(u => {
    if (u.id === currentUserId) return false;
    if (toRecipients.some(tr => tr.id === u.id)) return false;
    if (ccRecipients.some(cr => cr.id === u.id)) return false;
    if (!toInput.trim()) return true;
    const q = toInput.toLowerCase();
    return (
      u.name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.department?.name?.toLowerCase().includes(q) ||
      u.role?.name?.toLowerCase().includes(q)
    );
  });

  // Filtered recipients for CC
  const filteredCcRecipients = recipients.filter(u => {
    if (u.id === currentUserId) return false;
    if (toRecipients.some(tr => tr.id === u.id)) return false;
    if (ccRecipients.some(cr => cr.id === u.id)) return false;
    if (!ccInput.trim()) return true;
    const q = ccInput.toLowerCase();
    return (
      u.name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.department?.name?.toLowerCase().includes(q) ||
      u.role?.name?.toLowerCase().includes(q)
    );
  });

  const handleSelectToRecipient = (user: any) => {
    setToRecipients(prev => [...prev, user]);
    setToInput('');
    setShowToSuggestions(false);
    toInputRef.current?.focus();
  };

  const handleRemoveToRecipient = (userId: string) => {
    setToRecipients(prev => prev.filter(u => u.id !== userId));
  };

  const handleSelectCcRecipient = (user: any) => {
    setCcRecipients(prev => [...prev, user]);
    setCcInput('');
    setShowCcSuggestions(false);
    ccInputRef.current?.focus();
  };

  const handleRemoveCcRecipient = (userId: string) => {
    setCcRecipients(prev => prev.filter(u => u.id !== userId));
  };

  // Unread count
  const unreadCount = inboxList.filter(n => !n.isRead).length;

  // Starred lists combined
  const starredList = [
    ...inboxList.filter(n => n.isStarred),
    ...sentList.filter(n => n.isStarred && !inboxList.some(inb => inb.id === n.id))
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Filter list by search query
  const getDisplayList = () => {
    let list: any[] = [];
    if (activeTab === 'inbox') list = inboxList;
    else if (activeTab === 'sent') list = sentList;
    else if (activeTab === 'starred') list = starredList;

    if (!searchQuery.trim()) return list;

    const q = searchQuery.toLowerCase();
    return list.filter(item => 
      item.title?.toLowerCase().includes(q) ||
      item.message?.toLowerCase().includes(q) ||
      item.senderName?.toLowerCase().includes(q) ||
      item.recipientName?.toLowerCase().includes(q) ||
      item.toList?.toLowerCase().includes(q) ||
      item.ccList?.toLowerCase().includes(q)
    );
  };

  const displayList = getDisplayList();

  const getReplyRecipient = () => {
    if (!threadMessages.length) {
      return {
        id: selectedMail?.senderId || selectedMail?.userId,
        name: selectedMail?.senderName || selectedMail?.recipientName || 'Member'
      };
    }
    const lastMsg = threadMessages[threadMessages.length - 1];
    if (lastMsg.senderId && lastMsg.senderId !== currentUserId) {
      return { id: lastMsg.senderId, name: lastMsg.senderName };
    }
    const otherMsg = [...threadMessages].reverse().find(m => m.senderId && m.senderId !== currentUserId);
    if (otherMsg) {
      return { id: otherMsg.senderId, name: otherMsg.senderName };
    }
    return {
      id: lastMsg.userId || selectedMail?.recipientId,
      name: lastMsg.recipientName || lastMsg.toList || 'Member'
    };
  };

  // Filtered recipients for Reply CC
  const filteredReplyCcRecipients = recipients.filter(u => {
    if (u.id === currentUserId) return false;
    const target = getReplyRecipient();
    if (target?.id === u.id) return false;
    if (replyCcRecipients.some(cr => cr.id === u.id)) return false;
    if (!replyCcInput.trim()) return true;
    const q = replyCcInput.toLowerCase();
    return (
      u.name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.department?.name?.toLowerCase().includes(q) ||
      u.role?.name?.toLowerCase().includes(q)
    );
  });

  // Fetch full conversation thread (Gmail style)
  const fetchThread = async (mail: any) => {
    if (!mail) return;
    setIsLoadingThread(true);
    try {
      const threadTargetId = mail.threadId || mail.batchId || mail.id;
      const res = await fetch(`/api/notifications?threadId=${encodeURIComponent(threadTargetId)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.threadMessages && data.threadMessages.length > 0) {
          setThreadMessages(data.threadMessages);
          const readIds = new Set(data.threadMessages.map((m: any) => m.id));
          setInboxList(prev => prev.map(n => readIds.has(n.id) ? { ...n, isRead: true } : n));
        } else {
          setThreadMessages([mail]);
        }
      } else {
        setThreadMessages([mail]);
      }
    } catch (e) {
      console.error('Failed to fetch thread messages', e);
      setThreadMessages([mail]);
    } finally {
      setIsLoadingThread(false);
    }
  };

  const handleOpenMail = (mail: any) => {
    setSelectedMail(mail);
    setThreadMessages([mail]);
    setIsReplyExpanded(false);
    setReplyText('');
    setReplyFile(null);
    setReplyFilePreview(null);
    setShowReplyCc(false);
    setReplyCcRecipients([]);
    if (activeTab === 'inbox') handleMarkAsRead(mail);
    fetchThread(mail);
  };

  // Send Inline Reply
  const handleSendInlineReply = async () => {
    if ((!replyText.trim() && !replyFile) || isSendingReply) return;
    const targetRecipient = getReplyRecipient();
    if (!targetRecipient?.id) {
      alert('Could not determine recipient for reply');
      return;
    }

    setIsSendingReply(true);
    try {
      let attachmentData: any = null;
      if (replyFile) {
        const formData = new FormData();
        formData.append('file', replyFile);
        const uploadRes = await fetch('/api/notifications/upload', {
          method: 'POST',
          body: formData
        });
        if (uploadRes.ok) {
          attachmentData = await uploadRes.json();
        } else {
          throw new Error('Failed to upload attachment');
        }
      }

      const rootMail = threadMessages[0] || selectedMail;
      const cleanSubject = rootMail.title.startsWith('Re:') ? rootMail.title : `Re: ${rootMail.title}`;
      const threadIdToUse = rootMail.threadId || rootMail.batchId || rootMail.id;
      const parentIdToUse = threadMessages[threadMessages.length - 1]?.id || rootMail.id;

      const payload = {
        recipientIds: [targetRecipient.id],
        ccUserIds: replyCcRecipients.map(u => u.id),
        title: cleanSubject,
        message: replyText.trim(),
        threadId: threadIdToUse,
        parentId: parentIdToUse,
        fileUrl: attachmentData?.fileUrl || null,
        fileName: attachmentData?.fileName || null,
        fileType: attachmentData?.fileType || null,
        fileSize: attachmentData?.fileSize || null
      };

      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to send reply');
      }

      const newReplyObj = {
        id: crypto.randomUUID(),
        userId: targetRecipient.id,
        senderId: currentUserId,
        senderName: currentUserName || 'You',
        recipientName: targetRecipient.name,
        toList: targetRecipient.name,
        ccList: replyCcRecipients.map(u => u.name).join(', ') || null,
        title: cleanSubject,
        message: replyText.trim(),
        fileUrl: attachmentData?.fileUrl || null,
        fileName: attachmentData?.fileName || null,
        fileType: attachmentData?.fileType || null,
        fileSize: attachmentData?.fileSize || null,
        createdAt: new Date().toISOString(),
        isRead: true,
        isStarred: false,
        threadId: threadIdToUse,
        parentId: parentIdToUse
      };

      setThreadMessages(prev => [...prev, newReplyObj]);
      setReplyText('');
      setReplyFile(null);
      setReplyFilePreview(null);
      setIsReplyExpanded(false);
      setShowReplyCc(false);
      setReplyCcRecipients([]);

      handleRefresh();

      setTimeout(() => {
        threadBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } catch (e: any) {
      console.error('Error sending reply:', e);
      alert(e.message || 'Failed to send reply');
    } finally {
      setIsSendingReply(false);
    }
  };

  // Refresh lists
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const [inboxRes, sentRes] = await Promise.all([
        fetch('/api/notifications?tab=inbox'),
        fetch('/api/notifications?tab=sent')
      ]);
      if (inboxRes.ok) {
        const data = await inboxRes.json();
        setInboxList(data.notifications || []);
      }
      if (sentRes.ok) {
        const data = await sentRes.json();
        setSentList(data.notifications || []);
      }
    } catch (e) {
      console.error('Refresh error:', e);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Mark single as read
  const handleMarkAsRead = async (mail: any) => {
    if (mail.isRead) return;
    try {
      const res = await fetch(`/api/notifications/${mail.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead: true })
      });
      if (res.ok) {
        setInboxList(prev => prev.map(n => n.id === mail.id ? { ...n, isRead: true } : n));
        if (selectedMail?.id === mail.id) {
          setSelectedMail((prev: any) => prev ? { ...prev, isRead: true } : null);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Mark all as read
  const handleMarkAllAsRead = async () => {
    try {
      const res = await fetch('/api/notifications/mark-all-read', { method: 'POST' });
      if (res.ok) {
        setInboxList(prev => prev.map(n => ({ ...n, isRead: true })));
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Toggle Star
  const handleToggleStar = async (e: React.MouseEvent, mail: any) => {
    e.stopPropagation();
    const newStar = !mail.isStarred;
    try {
      const res = await fetch(`/api/notifications/${mail.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isStarred: newStar })
      });
      if (res.ok) {
        setInboxList(prev => prev.map(n => n.id === mail.id ? { ...n, isStarred: newStar } : n));
        setSentList(prev => prev.map(n => n.id === mail.id ? { ...n, isStarred: newStar } : n));
        if (selectedMail?.id === mail.id) {
          setSelectedMail((prev: any) => prev ? { ...prev, isStarred: newStar } : null);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Delete Mail
  const handleDeleteMail = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this mail?')) return;
    try {
      const res = await fetch(`/api/notifications/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setInboxList(prev => prev.filter(n => n.id !== id));
        setSentList(prev => prev.filter(n => n.id !== id));
        if (selectedMail?.id === id) {
          setSelectedMail(null);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 150MB check
    if (file.size > 150 * 1024 * 1024) {
      alert('File size exceeds the 150MB limit.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setSelectedFile(file);

    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      setFilePreviewUrl(url);
    } else {
      setFilePreviewUrl(null);
    }
  };

  const handleRemoveSelectedFile = () => {
    if (filePreviewUrl) {
      URL.revokeObjectURL(filePreviewUrl);
    }
    setSelectedFile(null);
    setFilePreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Open Compose
  const handleOpenCompose = (replyTo?: { recipientId: string; subject: string }) => {
    if (replyTo) {
      const match = recipients.find(u => u.id === replyTo.recipientId);
      setToRecipients(match ? [match] : []);
      setComposeSubject(replyTo.subject.startsWith('Re:') ? replyTo.subject : `Re: ${replyTo.subject}`);
      setComposeBody('');
    } else {
      setToRecipients([]);
      setComposeSubject('');
      setComposeBody('');
    }
    setToInput('');
    setShowToSuggestions(false);
    setIsBroadcast(false);
    setCcRecipients([]);
    setCcInput('');
    setShowCcSuggestions(false);
    setShowCcField(false);
    handleRemoveSelectedFile();
    setComposeError('');
    setIsComposeOpen(true);
  };

  // Send Mail
  const handleSendMail = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Auto-select if user typed in TO input without clicking
    let finalToRecipients = [...toRecipients];
    if (!isBroadcast && finalToRecipients.length === 0 && toInput.trim()) {
      const match = filteredToRecipients[0];
      if (match) {
        finalToRecipients = [match];
        setToRecipients([match]);
      }
    }

    let finalCcRecipients = [...ccRecipients];
    if (showCcField && ccInput.trim()) {
      const match = filteredCcRecipients[0];
      if (match) {
        finalCcRecipients = [...finalCcRecipients, match];
        setCcRecipients(finalCcRecipients);
      }
    }

    if (!isBroadcast && finalToRecipients.length === 0) {
      setComposeError('Please select at least one recipient.');
      return;
    }
    if (!composeSubject.trim()) {
      setComposeError('Please enter a subject.');
      return;
    }
    if (!composeBody.trim() && !selectedFile) {
      setComposeError('Please write a message or attach a file.');
      return;
    }

    setIsSending(true);
    setComposeError('');

    try {
      let attachmentData: { fileUrl: string; fileName: string; fileType: string; fileSize: number } | null = null;

      if (selectedFile) {
        setIsUploading(true);
        const formData = new FormData();
        formData.append('file', selectedFile);

        const uploadRes = await fetch('/api/notifications/upload', {
          method: 'POST',
          body: formData
        });

        if (!uploadRes.ok) {
          const errData = await uploadRes.json();
          throw new Error(errData.error || 'Failed to upload attachment');
        }

        attachmentData = await uploadRes.json();
        setIsUploading(false);
      }

      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientIds: finalToRecipients.map(u => u.id),
          ccUserIds: finalCcRecipients.map(u => u.id),
          isBroadcast,
          title: composeSubject.trim(),
          message: composeBody.trim(),
          ...(attachmentData ? {
            fileUrl: attachmentData.fileUrl,
            fileName: attachmentData.fileName,
            fileType: attachmentData.fileType,
            fileSize: attachmentData.fileSize
          } : {})
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setComposeError(data.error || 'Failed to send mail.');
        return;
      }

      handleRemoveSelectedFile();
      setIsComposeOpen(false);
      // Refresh and switch to Sent tab to see the sent email
      await handleRefresh();
      setActiveTab('sent');
      setSelectedMail(null);
    } catch (e: any) {
      console.error('Send mail error:', e);
      setComposeError(e.message || 'Failed to send mail. Please try again.');
    } finally {
      setIsSending(false);
      setIsUploading(false);
    }
  };

  // Format date helper
  const formatMailDate = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return isToday(date) ? format(date, 'h:mm a') : format(date, 'MMM d');
  };

  return (
    <div className="h-[calc(100vh-120px)] flex flex-col max-w-[1500px] mx-auto pb-2">
      {/* Top Header */}
      <div className="mb-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-400 text-white flex items-center justify-center shadow-md">
            <Mail className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Mail & Messages</h1>
            <p className="text-xs text-gray-500 font-medium">Internal mail system for team communication</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            className="h-8 gap-1.5 border-gray-200/80 bg-white/70 hover:bg-white text-gray-600 text-xs shadow-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Main Mail Container */}
      <div className="flex-1 min-h-0 bg-white/50 backdrop-blur-md rounded-2xl border border-white/60 shadow-lg flex overflow-hidden">
        {/* Left Navigation Bar */}
        <div className="w-64 border-r border-gray-200/60 p-4 flex flex-col shrink-0 bg-white/40">
          {/* Compose Button */}
          <button
            onClick={() => handleOpenCompose()}
            className="w-full mb-6 py-3 px-4 rounded-xl bg-gradient-to-r from-[#CC9630] to-[#B3832A] hover:opacity-95 text-white font-bold text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 group scale-[1.01]"
          >
            <PenSquare className="h-4 w-4 transition-transform group-hover:scale-110" />
            <span>Compose Mail</span>
          </button>

          {/* Navigation Tabs */}
          <div className="space-y-1.5 flex-1">
            <button
              onClick={() => {
                setActiveTab('inbox');
                setSelectedMail(null);
              }}
              className={`w-full flex items-center justify-between p-3 rounded-xl transition-all text-left ${
                activeTab === 'inbox'
                  ? 'bg-[#CC9630]/20 border border-[#CC9630]/40 font-bold text-gray-900 shadow-xs'
                  : 'hover:bg-white/60 text-gray-600 font-medium border border-transparent'
              }`}
            >
              <div className="flex items-center gap-3">
                <Inbox className={`h-4 w-4 ${activeTab === 'inbox' ? 'text-[#CC9630]' : 'text-gray-400'}`} />
                <span className="text-sm">Inbox</span>
              </div>
              {unreadCount > 0 && (
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#CC9630] text-white shadow-xs">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab('starred');
                setSelectedMail(null);
              }}
              className={`w-full flex items-center justify-between p-3 rounded-xl transition-all text-left ${
                activeTab === 'starred'
                  ? 'bg-[#CC9630]/20 border border-[#CC9630]/40 font-bold text-gray-900 shadow-xs'
                  : 'hover:bg-white/60 text-gray-600 font-medium border border-transparent'
              }`}
            >
              <div className="flex items-center gap-3">
                <Star className={`h-4 w-4 ${activeTab === 'starred' ? 'text-amber-500 fill-amber-500' : 'text-gray-400'}`} />
                <span className="text-sm">Starred</span>
              </div>
              {starredList.length > 0 && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                  {starredList.length}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab('sent');
                setSelectedMail(null);
              }}
              className={`w-full flex items-center justify-between p-3 rounded-xl transition-all text-left ${
                activeTab === 'sent'
                  ? 'bg-[#CC9630]/20 border border-[#CC9630]/40 font-bold text-gray-900 shadow-xs'
                  : 'hover:bg-white/60 text-gray-600 font-medium border border-transparent'
              }`}
            >
              <div className="flex items-center gap-3">
                <Send className={`h-4 w-4 ${activeTab === 'sent' ? 'text-[#CC9630]' : 'text-gray-400'}`} />
                <span className="text-sm">Sent</span>
              </div>
              {sentList.length > 0 && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                  {sentList.length}
                </span>
              )}
            </button>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/60 text-[11px] text-amber-900/80">
            <span className="font-bold block mb-0.5">📧 Internal Mail</span>
            Send messages, updates, and announcements directly to team members.
          </div>
        </div>

        {/* Right Content Area: List OR Detail View */}
        <div className="flex-1 flex flex-col min-w-0 h-full bg-slate-50/30">
          {selectedMail ? (
            /* Mail Detail View */
            <div className="flex-1 flex flex-col h-full bg-white/90 overflow-hidden">
              {/* Detail Top Bar */}
              <div className="p-4 border-b border-gray-200/70 flex items-center justify-between shrink-0 bg-white">
                <div className="flex items-center gap-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedMail(null)}
                    className="h-8 gap-1.5 text-gray-600 hover:text-gray-900"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to {activeTab}
                  </Button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={(e) => handleToggleStar(e, selectedMail)}
                    className="p-2 rounded-lg text-gray-400 hover:text-amber-500 hover:bg-gray-100 transition-colors"
                    title={selectedMail.isStarred ? 'Unstar' : 'Star'}
                  >
                    <Star className={`h-4 w-4 ${selectedMail.isStarred ? 'text-amber-500 fill-amber-500' : ''}`} />
                  </button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setIsReplyExpanded(true);
                      setTimeout(() => {
                        replyTextareaRef.current?.focus();
                        replyTextareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }, 50);
                    }}
                    className="h-8 gap-1.5 border-[#CC9630]/40 bg-amber-50/50 hover:bg-[#CC9630] hover:text-white text-xs font-semibold text-[#8A5A12] shadow-xs cursor-pointer transition-colors"
                  >
                    <Reply className="h-3.5 w-3.5 text-[#CC9630]" />
                    Reply
                  </Button>

                  <button
                    onClick={(e) => handleDeleteMail(e, selectedMail.id)}
                    className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    title="Delete Mail"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Detail Content: Gmail-Style Thread Conversation Stream */}
              <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6">
                {/* Thread Subject Header */}
                <div className="pb-4 border-b border-gray-200/80">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-2xl font-bold text-gray-900 tracking-tight">
                      {selectedMail.title.replace(/^(Re:\s*)+/i, '')}
                    </h2>
                    {threadMessages.length > 1 && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200/80 shrink-0">
                        {threadMessages.length} messages
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <p className="text-xs text-gray-400">
                      Conversation with <span className="font-semibold text-gray-600">{getReplyRecipient().name}</span>
                    </p>
                    {isLoadingThread && (
                      <span className="text-[11px] text-[#CC9630] flex items-center gap-1 font-medium">
                        <Loader2 className="h-3 w-3 animate-spin" /> Syncing thread...
                      </span>
                    )}
                  </div>
                </div>

                {/* Messages Sequence (All emails in thread in chronological order) */}
                <div className="space-y-4">
                  {threadMessages.map((msg, index) => {
                    const isSenderMe = msg.senderId === currentUserId;
                    const isFirst = index === 0;

                    return (
                      <div key={msg.id || index} className="space-y-2">
                        {/* Message Card */}
                        <div 
                          className={`rounded-2xl border transition-all ${
                            isSenderMe
                              ? 'bg-amber-50/30 border-amber-200/80 shadow-xs'
                              : 'bg-white border-gray-200/80 shadow-xs'
                          }`}
                        >
                          {/* Header */}
                          <div className="p-4 px-5 border-b border-gray-100 flex items-start justify-between gap-4">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className={`h-10 w-10 rounded-full flex items-center justify-center font-bold text-sm shadow-xs shrink-0 ${
                                isSenderMe
                                  ? 'bg-gradient-to-br from-[#CC9630] to-[#B3832A] text-white'
                                  : 'bg-gradient-to-br from-amber-600 to-amber-700 text-white'
                              }`}>
                                {msg.senderName?.charAt(0).toUpperCase() || 'U'}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-gray-900 text-sm">
                                    {msg.senderName || 'System Admin'}
                                  </span>
                                  {isSenderMe && (
                                    <span className="text-[10px] font-bold px-2 py-0.2 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                                      You
                                    </span>
                                  )}
                                  {!isFirst && (
                                    <span className="text-[10px] font-semibold px-2 py-0.2 rounded bg-gray-100 text-gray-600">
                                      Reply #{index}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-gray-500 mt-0.5 space-y-0.5">
                                  <p className="truncate">
                                    To: <span className="font-semibold text-gray-800">{msg.toList || msg.recipientName || 'You'}</span>
                                  </p>
                                  {msg.ccList && (
                                    <p className="flex items-center gap-1.5 truncate">
                                      <span className="font-bold px-1.5 py-0.2 rounded bg-gray-100 text-gray-700 text-[10px]">Cc</span>
                                      <span className="font-medium text-gray-600">{msg.ccList}</span>
                                      {msg.isCc && (
                                        <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                                          You were Cc&apos;d
                                        </span>
                                      )}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>

                            <span className="text-xs text-gray-400 font-medium shrink-0 pt-0.5">
                              {format(new Date(msg.createdAt), 'EEE, MMM d, yyyy • h:mm a')}
                            </span>
                          </div>

                          {/* Message Body */}
                          <div className="p-5 text-gray-800 text-sm leading-relaxed font-sans">
                            {renderMailBody(msg.message)}
                          </div>

                          {/* Attachment (if any) */}
                          {msg.fileUrl && (
                            <div className="px-5 pb-5 pt-1">
                              {msg.fileType === 'image' ? (
                                <div className="space-y-2">
                                  <div 
                                    className="relative group rounded-xl overflow-hidden max-h-80 max-w-md border border-gray-200/80 bg-gray-50 cursor-pointer shadow-xs"
                                    onClick={() => setPreviewModalImage(msg.fileUrl)}
                                  >
                                    <img 
                                      src={msg.fileUrl} 
                                      alt={msg.fileName || 'Attached Image'} 
                                      className="w-full h-auto object-cover max-h-80 transition-transform duration-200 group-hover:scale-[1.02]"
                                    />
                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                                      <span className="p-2 rounded-full bg-white/95 text-gray-800 shadow-md">
                                        <Eye className="h-4 w-4" />
                                      </span>
                                      <a
                                        href={msg.fileUrl}
                                        download={msg.fileName || 'image'}
                                        onClick={(e) => e.stopPropagation()}
                                        className="p-2 rounded-full bg-white/95 text-gray-800 hover:text-black shadow-md"
                                        title="Download image"
                                      >
                                        <Download className="h-4 w-4" />
                                      </a>
                                    </div>
                                  </div>
                                  {msg.fileName && (
                                    <div className="text-xs text-gray-500 flex items-center gap-2">
                                      <span className="font-semibold text-gray-700">{msg.fileName}</span>
                                      {msg.fileSize ? <span>• {formatFileSize(msg.fileSize)}</span> : null}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 bg-gray-50/80 hover:bg-gray-100/80 transition-all max-w-md">
                                  <div className="p-2 rounded-lg bg-white shadow-xs shrink-0 border border-gray-100">
                                    {getDocumentIcon(msg.fileName)}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="font-bold text-xs text-gray-900 truncate" title={msg.fileName || 'Document'}>
                                      {msg.fileName || 'Document'}
                                    </p>
                                    <p className="text-[11px] text-gray-500 mt-0.5">
                                      {formatFileSize(msg.fileSize) || 'Document file'}
                                    </p>
                                  </div>
                                  <a
                                    href={msg.fileUrl}
                                    download={msg.fileName || 'document'}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-2 rounded-lg bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 shadow-xs shrink-0 transition-colors"
                                    title="Download document"
                                  >
                                    <Download className="h-4 w-4 text-[#CC9630]" />
                                  </a>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Subtle thread connector line if not last */}
                        {index < threadMessages.length - 1 && (
                          <div className="flex justify-center py-0.5">
                            <div className="w-0.5 h-3 bg-amber-200/70 rounded-full" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Inline Reply Composer (Gmail style: appears below the conversation) */}
                <div className="pt-4" ref={threadBottomRef}>
                  {!isReplyExpanded ? (
                    <div 
                      onClick={() => {
                        setIsReplyExpanded(true);
                        setTimeout(() => replyTextareaRef.current?.focus(), 50);
                      }}
                      className="p-4 rounded-2xl border border-gray-200/90 bg-gray-50/80 hover:bg-amber-50/60 hover:border-amber-300 transition-all cursor-pointer flex items-center justify-between group shadow-xs"
                    >
                      <div className="flex items-center gap-3 text-gray-500 group-hover:text-amber-900 text-sm">
                        <Reply className="h-4 w-4 text-[#CC9630]" />
                        <span>Click here to reply to <b>{getReplyRecipient().name}</b>...</span>
                      </div>
                      <Button size="sm" className="h-7 px-3 text-xs bg-[#CC9630] text-white group-hover:bg-[#B3832A] shadow-xs cursor-pointer">
                        <Reply className="h-3 w-3 mr-1" />
                        Reply
                      </Button>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[#CC9630]/60 bg-white p-5 shadow-lg animate-in fade-in duration-200 space-y-3.5">
                      {/* Reply Header */}
                      <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <Reply className="h-4 w-4 text-[#CC9630]" />
                          <span className="text-xs text-gray-500">Replying to</span>
                          <span className="text-xs font-bold text-gray-900 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                            {getReplyRecipient().name}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          {!showReplyCc && (
                            <button
                              type="button"
                              onClick={() => setShowReplyCc(true)}
                              className="text-xs text-[#CC9630] hover:underline font-semibold cursor-pointer"
                            >
                              + Add Cc
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsReplyExpanded(false);
                              setReplyText('');
                              setReplyFile(null);
                              setReplyFilePreview(null);
                            }}
                            className="p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                            title="Discard Reply"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Optional CC selector */}
                      {showReplyCc && (
                        <div className="space-y-1.5 relative" ref={replyCcContainerRef}>
                          <div className="flex items-center gap-1.5 p-2 rounded-xl border border-gray-200 bg-gray-50/70 flex-wrap">
                            <span className="text-xs font-bold text-gray-500 uppercase px-1">Cc:</span>
                            {replyCcRecipients.map(u => (
                              <span key={u.id} className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                                {u.name}
                                <button
                                  type="button"
                                  onClick={() => setReplyCcRecipients(prev => prev.filter(x => x.id !== u.id))}
                                  className="hover:text-red-600"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                            <input
                              type="text"
                              placeholder="Type colleague name for CC..."
                              value={replyCcInput}
                              onChange={(e) => {
                                setReplyCcInput(e.target.value);
                                setShowReplyCcSuggestions(true);
                              }}
                              onFocus={() => setShowReplyCcSuggestions(true)}
                              className="flex-1 min-w-[140px] text-xs bg-transparent outline-none text-gray-800 placeholder-gray-400"
                            />
                          </div>

                          {showReplyCcSuggestions && filteredReplyCcRecipients.length > 0 && (
                            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl max-h-48 overflow-y-auto z-20 divide-y divide-gray-50">
                              {filteredReplyCcRecipients.slice(0, 8).map(u => (
                                <div
                                  key={u.id}
                                  onClick={() => {
                                    setReplyCcRecipients(prev => [...prev, u]);
                                    setReplyCcInput('');
                                    setShowReplyCcSuggestions(false);
                                  }}
                                  className="p-2.5 px-3 hover:bg-amber-50/60 cursor-pointer text-xs flex items-center justify-between"
                                >
                                  <div>
                                    <span className="font-semibold text-gray-900">{u.name}</span>
                                    <span className="text-gray-400 ml-2">({u.email})</span>
                                  </div>
                                  <span className="text-[10px] text-[#A47148]">{u.department?.name || u.role?.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Textarea */}
                      <textarea
                        ref={replyTextareaRef}
                        rows={4}
                        placeholder={`Write your reply to ${getReplyRecipient().name}...`}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        className="w-full text-sm rounded-xl p-3 border border-gray-200 focus:border-[#CC9630] focus:ring-2 focus:ring-[#CC9630]/20 outline-none resize-y placeholder:text-gray-400 font-sans"
                      />

                      {/* Selected Attachment preview in Reply box */}
                      {replyFile && (
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            {replyFilePreview ? (
                              <img src={replyFilePreview} alt="Preview" className="h-6 w-6 object-cover rounded border border-amber-300 shrink-0" />
                            ) : (
                              <Paperclip className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                            )}
                            <span className="font-semibold text-gray-800 truncate">{replyFile.name}</span>
                            <span className="text-gray-500 shrink-0">({formatFileSize(replyFile.size)})</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setReplyFile(null);
                              setReplyFilePreview(null);
                              if (replyFileInputRef.current) replyFileInputRef.current.value = '';
                            }}
                            className="p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-amber-100 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Hidden File Input for Reply */}
                      <input
                        type="file"
                        ref={replyFileInputRef}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            if (file.size > 150 * 1024 * 1024) {
                              alert('File exceeds 150MB limit');
                              return;
                            }
                            setReplyFile(file);
                            if (file.type.startsWith('image/')) {
                              setReplyFilePreview(URL.createObjectURL(file));
                            } else {
                              setReplyFilePreview(null);
                            }
                          }
                        }}
                        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar"
                        className="hidden"
                      />

                      {/* Reply Footer Actions */}
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => replyFileInputRef.current?.click()}
                            className="h-8 px-2.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-600 flex items-center gap-1.5 transition-colors cursor-pointer"
                            title="Attach File / Document / Image (up to 150MB)"
                          >
                            <Paperclip className="h-3.5 w-3.5 text-[#CC9630]" />
                            <span>Attach</span>
                          </button>
                          <span className="text-[11px] text-gray-400">Max 150MB</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            type="button"
                            onClick={() => {
                              setIsReplyExpanded(false);
                              setReplyText('');
                              setReplyFile(null);
                            }}
                            className="h-8 text-xs text-gray-500 hover:text-gray-700 cursor-pointer"
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            type="button"
                            disabled={(!replyText.trim() && !replyFile) || isSendingReply}
                            onClick={handleSendInlineReply}
                            className="h-8 px-4 text-xs font-semibold bg-gradient-to-r from-[#CC9630] to-[#B3832A] text-white hover:opacity-90 shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                          >
                            {isSendingReply ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Sending Reply...</span>
                              </>
                            ) : (
                              <>
                                <Send className="h-3.5 w-3.5" />
                                <span>Send Reply</span>
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Mail List View */
            <div className="flex-1 flex flex-col h-full overflow-hidden">
              {/* List Header Bar */}
              <div className="p-4 border-b border-gray-200/60 bg-white/70 backdrop-blur-sm flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <h3 className="font-bold text-lg text-gray-900 capitalize flex items-center gap-2">
                    {activeTab === 'inbox' && <Inbox className="h-5 w-5 text-[#CC9630]" />}
                    {activeTab === 'starred' && <Star className="h-5 w-5 text-amber-500 fill-amber-500" />}
                    {activeTab === 'sent' && <Send className="h-5 w-5 text-[#CC9630]" />}
                    {activeTab}
                  </h3>
                  <span className="text-xs text-gray-500 font-medium">
                    ({displayList.length} {displayList.length === 1 ? 'mail' : 'mails'})
                  </span>
                </div>

                {/* Search Bar & Action Buttons */}
                <div className="flex items-center gap-3">
                  <div className="relative w-64">
                    <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search mail..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full h-8 pl-8 pr-3 text-xs rounded-lg bg-white border border-gray-200 focus:border-[#CC9630] focus:ring-1 focus:ring-[#CC9630] outline-none shadow-xs"
                    />
                  </div>

                  {activeTab === 'inbox' && unreadCount > 0 && (
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={handleMarkAllAsRead}
                      className="h-8 text-xs border-amber-300 text-amber-800 hover:bg-amber-50 font-semibold shadow-xs"
                    >
                      <Check className="h-3.5 w-3.5 mr-1 text-[#CC9630]" />
                      Mark all as read
                    </Button>
                  )}
                </div>
              </div>

              {/* Mails Table / List */}
              <div className="flex-1 overflow-y-auto">
                {displayList.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-gray-400 gap-3 py-16">
                    <div className="h-14 w-14 rounded-full bg-amber-50 text-[#CC9630] flex items-center justify-center">
                      {activeTab === 'inbox' && <Inbox className="h-7 w-7 opacity-70" />}
                      {activeTab === 'starred' && <Star className="h-7 w-7 opacity-70" />}
                      {activeTab === 'sent' && <Send className="h-7 w-7 opacity-70" />}
                    </div>
                    <p className="font-bold text-gray-600 text-base">
                      {searchQuery ? 'No matching mails found' : activeTab === 'inbox' ? 'Your inbox is empty' : activeTab === 'starred' ? 'No starred mails' : 'No sent mails yet'}
                    </p>
                    <p className="text-xs text-gray-400 max-w-sm text-center">
                      {activeTab === 'inbox' 
                        ? 'When you receive mails or announcements, they will appear here.'
                        : activeTab === 'starred'
                        ? 'Star important mails to easily access them in this tab.'
                        : 'Mails and announcements you send will appear here.'}
                    </p>
                    {activeTab === 'sent' && (
                      <Button
                        size="sm"
                        onClick={() => handleOpenCompose()}
                        className="mt-2 bg-[#CC9630] hover:bg-[#B3832A] text-white text-xs font-bold shadow-xs"
                      >
                        <PenSquare className="h-3.5 w-3.5 mr-1.5" /> Compose New Mail
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100 bg-white/70">
                    {displayList.map((mail) => {
                      const isUnread = activeTab === 'inbox' && !mail.isRead;
                      const senderOrRecipient = activeTab === 'sent' 
                        ? `To: ${mail.toList || mail.recipientName || 'Member'}`
                        : (mail.senderName || 'System Admin');

                      return (
                        <div
                          key={mail.id}
                          onClick={() => handleOpenMail(mail)}
                          className={`p-3.5 px-4 flex items-center gap-3.5 hover:bg-amber-50/40 cursor-pointer transition-all ${
                            isUnread ? 'bg-amber-50/20 font-semibold' : ''
                          }`}
                        >
                          {/* Star toggle */}
                          <button
                            onClick={(e) => handleToggleStar(e, mail)}
                            className="p-1 rounded text-gray-300 hover:text-amber-500 hover:bg-gray-100 transition-colors shrink-0"
                            title={mail.isStarred ? 'Unstar' : 'Star'}
                          >
                            <Star className={`h-4 w-4 ${mail.isStarred ? 'text-amber-500 fill-amber-500' : ''}`} />
                          </button>

                          {/* Sender / Recipient */}
                          <div className="w-52 shrink-0 flex items-center gap-2 overflow-hidden">
                            {isUnread && (
                              <span className="h-2 w-2 rounded-full bg-[#CC9630] shrink-0"></span>
                            )}
                            <span className={`text-sm truncate ${isUnread ? 'font-bold text-gray-900' : 'text-gray-700'}`}>
                              {senderOrRecipient}
                            </span>
                            {activeTab === 'inbox' && mail.isCc && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                                Cc
                              </span>
                            )}
                          </div>

                          {/* Subject & Preview */}
                          <div className="flex-1 min-w-0 flex items-center gap-2 overflow-hidden text-sm">
                            <span className={`truncate shrink-0 max-w-[280px] ${isUnread ? 'font-bold text-gray-900' : 'text-gray-800'}`}>
                              {mail.title}
                            </span>
                            {mail.threadCount > 1 && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100/90 text-amber-900 border border-amber-200/80 shrink-0 shadow-2xs">
                                {mail.threadCount}
                              </span>
                            )}
                            {mail.fileUrl && (
                              <span title="Has attachment" className="shrink-0">
                                <Paperclip className="h-3.5 w-3.5 text-amber-600/80" />
                              </span>
                            )}
                            <span className="text-gray-400 shrink-0 font-normal">—</span>
                            <span className="text-xs text-gray-500 truncate font-normal">
                              {mail.message || mail.fileName || 'Attachment'}
                            </span>
                          </div>

                          {/* Date & Actions */}
                          <div className="shrink-0 flex items-center gap-3">
                            <span className="text-xs text-gray-400 font-medium whitespace-nowrap">
                              {formatMailDate(mail.createdAt)}
                            </span>
                            <button
                              onClick={(e) => handleDeleteMail(e, mail.id)}
                              className="p-1 text-gray-300 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compose Mail Modal */}
      {isComposeOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white/95 backdrop-blur-xl w-full max-w-xl rounded-2xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="p-4 px-6 bg-gradient-to-r from-amber-50 to-white border-b border-gray-200/80 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-gradient-to-tr from-[#CC9630] to-[#B3832A] text-white flex items-center justify-center shadow-xs">
                  <Mail className="h-4 w-4" />
                </div>
                <h3 className="font-bold text-base text-gray-900">Compose New Mail</h3>
              </div>
              <button
                onClick={() => setIsComposeOpen(false)}
                className="text-gray-400 hover:text-gray-700 p-1 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSendMail} className="p-6 space-y-4">
              {composeError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{composeError}</span>
                </div>
              )}

              {/* TO (Recipients) Input with Chips & Autocomplete */}
              <div className="relative" ref={toContainerRef}>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                    To (Recipients):
                  </label>
                  <div className="flex items-center gap-2">
                    {!isBroadcast && !showCcField && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowCcField(true);
                          setTimeout(() => ccInputRef.current?.focus(), 100);
                        }}
                        className="text-xs font-semibold text-[#CC9630] hover:text-[#B3832A] hover:underline transition-colors"
                      >
                        + Add Cc
                      </button>
                    )}
                    {!isBroadcast ? (
                      <button
                        type="button"
                        onClick={() => {
                          setIsBroadcast(true);
                          setToRecipients([]);
                          setToInput('');
                          setShowToSuggestions(false);
                        }}
                        className="text-xs font-medium text-gray-500 hover:text-amber-800 transition-colors"
                        title="Send to all team members"
                      >
                        📢 Broadcast All
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* To Chip Box */}
                <div 
                  onClick={() => toInputRef.current?.focus()}
                  className="min-h-[44px] p-1.5 px-2.5 bg-white border border-gray-200 rounded-xl flex flex-wrap items-center gap-1.5 focus-within:border-[#CC9630] focus-within:ring-1 focus-within:ring-[#CC9630] shadow-xs cursor-text transition-all"
                >
                  {isBroadcast ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold shadow-2xs">
                      <span>📢 All Team Members (Broadcast)</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsBroadcast(false);
                        }}
                        className="p-0.5 rounded-full hover:bg-amber-200 text-amber-800 hover:text-amber-950 transition-colors"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ) : (
                    <>
                      {toRecipients.map((user) => (
                        <span
                          key={user.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-50 to-amber-100/90 text-amber-950 border border-amber-200/90 text-xs font-semibold shadow-2xs animate-in zoom-in-95 duration-100"
                        >
                          <span className="font-bold">{user.name}</span>
                          {user.email && (
                            <span className="text-[11px] text-amber-800 font-normal">
                              &lt;{user.email}&gt;
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveToRecipient(user.id);
                            }}
                            className="p-0.5 rounded hover:bg-amber-200/80 text-amber-700 hover:text-red-700 transition-colors ml-0.5"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}

                      <input
                        ref={toInputRef}
                        type="text"
                        value={toInput}
                        onChange={(e) => {
                          setToInput(e.target.value);
                          setShowToSuggestions(true);
                        }}
                        onFocus={() => setShowToSuggestions(true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Backspace' && !toInput && toRecipients.length > 0) {
                            handleRemoveToRecipient(toRecipients[toRecipients.length - 1].id);
                          }
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (filteredToRecipients.length > 0) {
                              handleSelectToRecipient(filteredToRecipients[0]);
                            }
                          }
                        }}
                        placeholder={
                          toRecipients.length === 0
                            ? "Type email or name (e.g. 'neh')..."
                            : "Add another recipient..."
                        }
                        className="flex-1 min-w-[140px] h-7 border-none outline-none text-xs text-gray-800 bg-transparent placeholder:text-gray-400 font-medium px-1"
                      />
                    </>
                  )}
                </div>

                {/* Autocomplete Dropdown */}
                {showToSuggestions && !isBroadcast && (
                  <div className="absolute left-0 top-full mt-1.5 w-full bg-white rounded-xl shadow-xl border border-gray-200 z-50 max-h-56 overflow-y-auto divide-y divide-gray-100 animate-in fade-in zoom-in-95 duration-150">
                    {/* Broadcast Option */}
                    {toRecipients.length === 0 && (!toInput || 'all'.includes(toInput.toLowerCase()) || 'broadcast'.includes(toInput.toLowerCase())) && (
                      <div
                        onClick={() => {
                          setIsBroadcast(true);
                          setToRecipients([]);
                          setToInput('');
                          setShowToSuggestions(false);
                        }}
                        className="p-2.5 px-3 flex items-center gap-2 hover:bg-amber-50 cursor-pointer text-xs font-bold text-amber-900 transition-colors"
                      >
                        <span className="p-1 rounded-md bg-amber-100 text-amber-800">📢</span>
                        <div>
                          <p>All Team Members (Broadcast to Everyone)</p>
                          <p className="text-[10px] text-amber-700 font-normal">Sends to all users in the system</p>
                        </div>
                      </div>
                    )}

                    {filteredToRecipients.length > 0 ? (
                      filteredToRecipients.map((u) => (
                        <div
                          key={u.id}
                          onClick={() => handleSelectToRecipient(u)}
                          className="p-2 px-3 flex items-center justify-between hover:bg-amber-50 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="h-7 w-7 rounded-full bg-gradient-to-br from-[#CC9630] to-[#B3832A] text-white flex items-center justify-center font-bold text-xs shrink-0">
                              {u.name?.charAt(0).toUpperCase() || 'U'}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-gray-900 truncate">
                                {u.name}
                              </p>
                              <p className="text-[11px] text-gray-500 truncate">
                                {u.email || 'No email'}
                              </p>
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-700">
                              {u.role?.name || 'Member'}{u.department?.name ? ` • ${u.department.name}` : ''}
                            </span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-3 text-center text-xs text-gray-400">
                        {toInput ? `No members found matching "${toInput}"` : 'No more members available'}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* CC (Carbon Copy) Field */}
              {showCcField && !isBroadcast && (
                <div className="relative animate-in fade-in slide-in-from-top-1 duration-150" ref={ccContainerRef}>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                      Cc (Carbon Copy):
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCcField(false);
                        setCcRecipients([]);
                        setCcInput('');
                      }}
                      className="text-[11px] font-medium text-gray-400 hover:text-gray-600 transition-colors"
                    >
                      Hide Cc
                    </button>
                  </div>

                  {/* Cc Chip Box */}
                  <div 
                    onClick={() => ccInputRef.current?.focus()}
                    className="min-h-[44px] p-1.5 px-2.5 bg-white border border-gray-200 rounded-xl flex flex-wrap items-center gap-1.5 focus-within:border-[#CC9630] focus-within:ring-1 focus-within:ring-[#CC9630] shadow-xs cursor-text transition-all"
                  >
                    {ccRecipients.map((user) => (
                      <span
                        key={user.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-100 text-gray-900 border border-gray-200 text-xs font-semibold shadow-2xs animate-in zoom-in-95 duration-100"
                      >
                        <span className="font-bold">{user.name}</span>
                        {user.email && (
                          <span className="text-[11px] text-gray-600 font-normal">
                            &lt;{user.email}&gt;
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveCcRecipient(user.id);
                          }}
                          className="p-0.5 rounded hover:bg-gray-200 text-gray-600 hover:text-red-700 transition-colors ml-0.5"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}

                    <input
                      ref={ccInputRef}
                      type="text"
                      value={ccInput}
                      onChange={(e) => {
                        setCcInput(e.target.value);
                        setShowCcSuggestions(true);
                      }}
                      onFocus={() => setShowCcSuggestions(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Backspace' && !ccInput && ccRecipients.length > 0) {
                          handleRemoveCcRecipient(ccRecipients[ccRecipients.length - 1].id);
                        }
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (filteredCcRecipients.length > 0) {
                            handleSelectCcRecipient(filteredCcRecipients[0]);
                          }
                        }
                      }}
                      placeholder={
                        ccRecipients.length === 0
                          ? "Type email or name to Cc (e.g. 'neh')..."
                          : "Add another Cc recipient..."
                      }
                      className="flex-1 min-w-[140px] h-7 border-none outline-none text-xs text-gray-800 bg-transparent placeholder:text-gray-400 font-medium px-1"
                    />
                  </div>

                  {/* Cc Autocomplete Dropdown */}
                  {showCcSuggestions && (
                    <div className="absolute left-0 top-full mt-1.5 w-full bg-white rounded-xl shadow-xl border border-gray-200 z-50 max-h-56 overflow-y-auto divide-y divide-gray-100 animate-in fade-in zoom-in-95 duration-150">
                      {filteredCcRecipients.length > 0 ? (
                        filteredCcRecipients.map((u) => (
                          <div
                            key={u.id}
                            onClick={() => handleSelectCcRecipient(u)}
                            className="p-2 px-3 flex items-center justify-between hover:bg-amber-50 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="h-7 w-7 rounded-full bg-gray-200 text-gray-700 flex items-center justify-center font-bold text-xs shrink-0">
                                {u.name?.charAt(0).toUpperCase() || 'U'}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-gray-900 truncate">
                                  {u.name}
                                </p>
                                <p className="text-[11px] text-gray-500 truncate">
                                  {u.email || 'No email'}
                                </p>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-700">
                                {u.role?.name || 'Member'}{u.department?.name ? ` • ${u.department.name}` : ''}
                              </span>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-3 text-center text-xs text-gray-400">
                          {ccInput ? `No members found matching "${ccInput}"` : 'No more members available'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Subject */}
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Subject:
                </label>
                <input
                  type="text"
                  placeholder="Enter subject..."
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-xl bg-white border border-gray-200 focus:border-[#CC9630] focus:ring-1 focus:ring-[#CC9630] outline-none shadow-xs text-gray-800 font-medium"
                />
              </div>

              {/* Body */}
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Message:
                </label>
                <textarea
                  rows={5}
                  placeholder="Type your message here..."
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  className="w-full p-3 text-sm rounded-xl bg-white border border-gray-200 focus:border-[#CC9630] focus:ring-1 focus:ring-[#CC9630] outline-none shadow-xs text-gray-800 leading-relaxed font-sans"
                />
              </div>

              {/* Attachment Picker & Preview */}
              <div>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar"
                  className="hidden"
                />

                {!selectedFile ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-gray-300 hover:border-[#CC9630] bg-gray-50/70 hover:bg-amber-50/50 text-xs font-semibold text-gray-600 hover:text-amber-900 transition-all cursor-pointer"
                  >
                    <Paperclip className="h-4 w-4 text-[#CC9630]" />
                    <span>Attach Document or Image (up to 150MB)</span>
                  </button>
                ) : (
                  <div className="p-3 bg-amber-50/90 border border-amber-200/80 rounded-xl flex items-center justify-between gap-3 animate-in fade-in">
                    <div className="flex items-center gap-3 min-w-0">
                      {filePreviewUrl ? (
                        <div className="h-12 w-12 rounded-lg overflow-hidden border border-amber-200 bg-white shrink-0">
                          <img src={filePreviewUrl} alt="Preview" className="h-full w-full object-cover" />
                        </div>
                      ) : (
                        <div className="h-12 w-12 rounded-lg bg-white border border-amber-200 flex items-center justify-center shrink-0">
                          {getDocumentIcon(selectedFile.name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-900 uppercase">
                            {selectedFile.type.startsWith('image/') ? 'Image' : 'Document'}
                          </span>
                          <p className="text-xs font-semibold text-gray-900 truncate max-w-[280px]">{selectedFile.name}</p>
                        </div>
                        <p className="text-[11px] text-gray-500 mt-0.5">{formatFileSize(selectedFile.size)}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={handleRemoveSelectedFile}
                      className="h-8 w-8 text-gray-400 hover:text-gray-700 hover:bg-amber-100 rounded-full shrink-0"
                      title="Remove attachment"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>

              {/* Actions Footer */}
              <div className="pt-2 flex items-center justify-end gap-3 border-t border-gray-100">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsComposeOpen(false)}
                  className="text-gray-500 hover:text-gray-800 text-xs font-semibold"
                >
                  Discard
                </Button>
                <Button
                  type="submit"
                  disabled={isSending || isUploading}
                  className="bg-gradient-to-r from-[#CC9630] to-[#B3832A] hover:opacity-90 text-white font-bold text-xs h-9 px-5 rounded-xl shadow-md gap-2"
                >
                  {isSending || isUploading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  {isSending || isUploading ? 'Sending...' : 'Send Mail'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      {previewModalImage && (
        <div 
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setPreviewModalImage(null)}
        >
          <div 
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center bg-gray-950 rounded-2xl overflow-hidden border border-white/20 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between p-3 bg-black/60 border-b border-white/10 text-white">
              <span className="text-xs font-semibold text-gray-200">Image Preview</span>
              <div className="flex items-center gap-2">
                <a
                  href={previewModalImage}
                  download="image"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                  title="Download Image"
                >
                  <Download className="h-4 w-4" />
                </a>
                <button
                  onClick={() => setPreviewModalImage(null)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                  title="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-3 overflow-auto max-h-[calc(90vh-60px)] flex items-center justify-center">
              <img 
                src={previewModalImage} 
                alt="Full Preview" 
                className="max-h-[80vh] max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
