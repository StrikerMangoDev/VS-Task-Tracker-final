'use client';

import { useState, useEffect, useEffectEvent, useRef, useMemo } from 'react';
import { format } from 'date-fns';
import { 
  MessageSquare, 
  Send, 
  Users, 
  User, 
  X, 
  ShieldCheck, 
  Smile,
  RefreshCw,
  Lock,
  MessageCircle,
  Search,
  Paperclip,
  FileText,
  FileSpreadsheet,
  FileArchive,
  Download,
  Eye,
  Loader2,
  ArrowLeft,
  Plus,
  MessageSquarePlus,
  AtSign
} from 'lucide-react';
import { Button } from '@/components/ui/button';

function formatFileSize(bytes?: number | null) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

function formatRelativeTime(dateString?: string | null) {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return format(date, 'h:mm a');
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return format(date, 'EEE');
    return format(date, 'MMM d');
  } catch {
    return '';
  }
}

function playNotificationChime() {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.28);
  } catch {
    // Ignore audio permission/context errors
  }
}

interface ConversationItem {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string | null;
  role?: { name: string };
  department?: { name: string } | null;
  unreadCount: number;
  lastMessage?: {
    id: string;
    text: string;
    fileUrl?: string | null;
    fileName?: string | null;
    fileType?: string | null;
    senderId: string;
    createdAt: string;
  } | null;
  hasHistory: boolean;
}

function renderMessageWithMentions(text: string, isYou: boolean, knownNames: string[] = []) {
  if (!text) return null;

  const escapedNames = knownNames
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  const pattern = escapedNames.length > 0
    ? new RegExp(`(@(?:${escapedNames.join('|')})|@[A-Za-z0-9_]+)`, 'g')
    : /(@[A-Za-z0-9_]+)/g;

  const parts = text.split(pattern);

  return parts.map((part, i) => {
    if (part.startsWith('@') && part.length > 1) {
      return (
        <span
          key={i}
          className={`inline-flex items-center font-bold px-1.5 py-0.5 rounded-md text-[13px] mx-0.5 transition-colors ${
            isYou
              ? 'bg-white/25 text-white font-bold underline decoration-amber-200/50'
              : 'bg-amber-100/90 text-[#8B641B] border border-amber-300/70 font-semibold shadow-2xs'
          }`}
        >
          {part}
        </span>
      );
    }
    return part;
  });
}

export default function ChatClient({ 
  userRole, 
  currentUserId, 
  currentUserName,
  departmentName = 'Team',
  subDepartmentName,
  initialDmUser = null,
  initialChatType = 'channel',
  initialGroup = 'team',
}: { 
  userRole: string; 
  currentUserId: string; 
  currentUserName?: string; 
  departmentName?: string;
  subDepartmentName?: string;
  initialDmUser?: ConversationItem | null;
  initialChatType?: 'channel' | 'direct';
  initialGroup?: 'team' | 'management';
}) {
  // Navigation / Chat selection
  const [chatType, setChatType] = useState<'channel' | 'direct'>(initialChatType);
  const [activeChatGroup, setActiveChatGroup] = useState<'team' | 'management'>(initialGroup);
  const [selectedDirectUser, setSelectedDirectUser] = useState<ConversationItem | null>(initialDmUser);

  // Messages & Input
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);

  // File Attachment State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [previewModalImage, setPreviewModalImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Conversations & Members
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [totalUnreadDms, setTotalUnreadDms] = useState(0);
  const [memberSearch, setMemberSearch] = useState('');
  const [showMembersDialog, setShowMembersDialog] = useState(false);
  const [showNewDmModal, setShowNewDmModal] = useState(false);
  const [dmModalSearch, setDmModalSearch] = useState('');
  const [dmFilterDept, setDmFilterDept] = useState('ALL');
  const [channelMembers, setChannelMembers] = useState<any[]>([]);
  const [recentToast, setRecentToast] = useState<{ senderName: string; text: string; member: any } | null>(null);

  // @Mention / Tagging State (WhatsApp style)
  const [isMentionOpen, setIsMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionStartIndex, setMentionStartIndex] = useState<number>(-1);
  const [mentionSelectedIndex, setMentionSelectedIndex] = useState(0);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const mentionListRef = useRef<HTMLDivElement>(null);

  const prevTotalUnreadRef = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Race condition prevention: Track current active target and manage in-flight abort controller
  const activeTargetKeyRef = useRef<string>(
    initialChatType === 'direct' && initialDmUser?.id 
      ? `direct:${initialDmUser.id}` 
      : `channel:${initialGroup}`
  );
  const abortControllerRef = useRef<AbortController | null>(null);

  const canAccessManagementChat = ['SUPER_MANAGER', 'DEPARTMENT_MANAGER', 'DATA_ANALYST', 'ADMIN', 'CEO'].includes(userRole);

  // Fetch conversations and unread counts
  const fetchConversations = async (isInitial = false) => {
    try {
      const res = await fetch('/api/chat/conversations');
      if (res.ok) {
        const data = await res.json();
        const newConversations: ConversationItem[] = data.conversations || [];
        const newTotalUnread: number = data.totalUnread || 0;

        // Play sound and show toast if a new unread DM arrives
        if (!isInitial && newTotalUnread > prevTotalUnreadRef.current) {
          playNotificationChime();

          const incoming = newConversations.find(c => c.unreadCount > 0 && c.lastMessage?.senderId === c.id);
          if (incoming && incoming.lastMessage) {
            setRecentToast({
              senderName: incoming.name,
              text: incoming.lastMessage.text || (incoming.lastMessage.fileType === 'image' ? 'Sent an image' : 'Sent an attachment'),
              member: incoming
            });
            setTimeout(() => setRecentToast(null), 6000);
          }
        }

        prevTotalUnreadRef.current = newTotalUnread;
        setTotalUnreadDms(newTotalUnread);
        setConversations(newConversations);

        // Keep selectedDirectUser profile refreshed if it exists in conversations
        setSelectedDirectUser(prev => {
          if (!prev?.id) return prev;
          const updated = newConversations.find(c => c.id === prev.id);
          return updated ? { ...prev, ...updated } : prev;
        });
      }
    } catch (e) {
      console.error('Failed to fetch conversations:', e);
    }
  };

  // Poll conversations for live message delivery and unread badge updates
  useEffect(() => {
    fetchConversations(true);

    const onFocus = () => {
      if (!document.hidden) fetchConversations(false);
    };
    window.addEventListener('focus', onFocus);

    const interval = setInterval(() => {
      // Skip background tab execution to prevent Supabase connection exhaustion
      if (!document.hidden) {
        fetchConversations(false);
      }
    }, 12000);

    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(interval);
    };
  }, []);

  // Fetch messages with strict target guard & abort controller
  const fetchMessages = async (
    targetType: 'channel' | 'direct',
    targetGroup: 'team' | 'management',
    targetUserId?: string | null,
    showLoading = false
  ) => {
    const expectedKey = targetType === 'channel' ? `channel:${targetGroup}` : `direct:${targetUserId || ''}`;
    if (targetType === 'direct' && !targetUserId) return;

    if (showLoading) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      setIsLoading(true);
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const url = targetType === 'channel'
        ? `/api/chat?group=${targetGroup}`
        : `/api/chat?directUserId=${targetUserId}`;

      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return;

      const data = await res.json();

      // STRICT RACE-CONDITION GUARD:
      // If user switched to another chat while request was pending, discard this response!
      if (activeTargetKeyRef.current !== expectedKey) {
        return;
      }

      setChatMessages(data.messages || []);
    } catch (e: any) {
      if (e.name === 'AbortError') return;
      console.error('Error fetching chat messages:', e);
    } finally {
      if (activeTargetKeyRef.current === expectedKey && showLoading) {
        setIsLoading(false);
      }
    }
  };

  // Re-fetch when chat selection changes or interval fires
  useEffect(() => {
    const targetType = chatType;
    const targetGroup = activeChatGroup;
    const targetUserId = selectedDirectUser?.id || null;
    const currentKey = targetType === 'channel' ? `channel:${targetGroup}` : `direct:${targetUserId || ''}`;

    activeTargetKeyRef.current = currentKey;

    // Immediately fetch messages for active target
    fetchMessages(targetType, targetGroup, targetUserId, true);

    const onFocus = () => {
      if (!document.hidden) fetchMessages(targetType, targetGroup, targetUserId, false);
    };
    window.addEventListener('focus', onFocus);

    // Poll for active target only when tab is visible
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchMessages(targetType, targetGroup, targetUserId, false);
      }
    }, 8000);

    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(interval);
      abortControllerRef.current?.abort();
    };
  }, [chatType, activeChatGroup, selectedDirectUser?.id]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const fetchChannelMembers = async (groupToFetch?: 'team' | 'management') => {
    const targetGroup = groupToFetch || activeChatGroup;
    try {
      const res = await fetch(`/api/chat/members?group=${targetGroup}`);
      if (res.ok) {
        const data = await res.json();
        setChannelMembers(data.members || []);
      }
    } catch (e) {
      console.error('Failed to fetch channel members', e);
    }
  };

  const handleSelectDirectUser = (member: ConversationItem) => {
    if (chatType === 'direct' && selectedDirectUser?.id === member.id) return;

    // 1. Abort existing in-flight request
    abortControllerRef.current?.abort();

    // 2. Clear old messages immediately & update target key so no stale messages linger
    const newTargetKey = `direct:${member.id}`;
    activeTargetKeyRef.current = newTargetKey;
    setChatMessages([]);
    setIsLoading(true);

    // 3. Update active states
    setSelectedDirectUser(member);
    setChatType('direct');
    setIsMentionOpen(false);
    setMentionQuery('');
    setMentionStartIndex(-1);

    // 4. Optimistically clear unread count for this user in UI
    setConversations(prev => prev.map(c => c.id === member.id ? { ...c, unreadCount: 0 } : c));
    setTotalUnreadDms(prev => Math.max(0, prev - (member.unreadCount || 0)));

    // 5. Keep URL updated with ?dm=memberId
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('dm', member.id);
      window.history.replaceState(null, '', url.toString());
    } catch {}
  };

  const handleSwitchToChannel = (group: 'team' | 'management') => {
    if (chatType === 'channel' && activeChatGroup === group) return;

    // 1. Abort existing in-flight request
    abortControllerRef.current?.abort();

    // 2. Clear old messages immediately & update target key
    const newTargetKey = `channel:${group}`;
    activeTargetKeyRef.current = newTargetKey;
    setChatMessages([]);
    setIsLoading(true);

    // 3. Update active states
    setChatType('channel');
    setActiveChatGroup(group);
    setIsMentionOpen(false);
    setMentionQuery('');
    setMentionStartIndex(-1);
    fetchChannelMembers(group);

    // 4. Update URL
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('dm');
      url.searchParams.delete('user');
      window.history.replaceState(null, '', url.toString());
    } catch {}
  };

  const onPopState = useEffectEvent(() => {
    const params = new URLSearchParams(window.location.search);
    const dmId = params.get('dm') || params.get('user');
    if (!dmId) {
      handleSwitchToChannel('team');
      return;
    }
    const found = conversations.find(conversation => conversation.id === dmId);
    if (found) handleSelectDirectUser(found);
  });

  useEffect(() => {
    const handlePopState = () => onPopState();
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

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

  const handleSendMessage = async () => {
    if ((!chatInput.trim() && !selectedFile) || isSending || isUploading) return;
    const textToSend = chatInput.trim();
    const fileToUpload = selectedFile;

    setChatInput('');
    setIsMentionOpen(false);
    setMentionQuery('');
    setMentionStartIndex(-1);
    handleRemoveSelectedFile();
    setIsSending(true);

    try {
      let attachmentData: { fileUrl: string; fileName: string; fileType: string; fileSize: number } | null = null;

      if (fileToUpload) {
        setIsUploading(true);
        const formData = new FormData();
        formData.append('file', fileToUpload);

        const uploadRes = await fetch('/api/chat/upload', {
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

      const payload: any = { 
        text: textToSend,
        ...(attachmentData ? {
          fileUrl: attachmentData.fileUrl,
          fileName: attachmentData.fileName,
          fileType: attachmentData.fileType,
          fileSize: attachmentData.fileSize
        } : {})
      };

      if (chatType === 'channel') {
        payload.group = activeChatGroup;
      } else if (chatType === 'direct' && selectedDirectUser?.id) {
        payload.directUserId = selectedDirectUser.id;
      }

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const data = await res.json();
        const currentTargetKey = chatType === 'channel' 
          ? `channel:${activeChatGroup}` 
          : `direct:${selectedDirectUser?.id}`;

        if (activeTargetKeyRef.current === currentTargetKey) {
          setChatMessages(prev => {
            if (prev.some(m => m.id === data.message.id)) {
              return prev;
            }
            return [...prev, data.message];
          });
        }
        // Immediately refresh conversations list so snippets and order update
        fetchConversations(false);
      } else {
        setChatInput(textToSend);
      }
    } catch (e: any) {
      console.error('Error sending message:', e);
      alert(e.message || 'Failed to send message');
      setChatInput(textToSend);
    } finally {
      setIsSending(false);
      setIsUploading(false);
    }
  };

  // Automatically fetch channel members when group or chatType changes
  useEffect(() => {
    if (chatType === 'channel') {
      fetchChannelMembers(activeChatGroup);
    }
  }, [activeChatGroup, chatType]);

  // All members available for @mentions strictly scoped to the active chat context:
  // - In 1-on-1 (direct): ONLY the single person you are chatting with
  // - In Group/Channel: ONLY the members belonging to that specific channel (excluding self)
  const availableMentionMembers = useMemo(() => {
    if (chatType === 'direct') {
      // 1-on-1 direct chat: ONLY the 1 person you are chatting with
      if (!selectedDirectUser) return [];
      if (selectedDirectUser.id === currentUserId) return [];
      return [selectedDirectUser];
    }

    // Group / Channel chat: ONLY members belonging to this specific channel
    // Current user is excluded so you don't tag yourself
    return (channelMembers || []).filter(
      (m) => m && m.id && m.id !== currentUserId
    );
  }, [chatType, selectedDirectUser, channelMembers, currentUserId]);

  // Known member names across channels and conversations for formatting @mentions in bubbles
  const knownMemberNames = useMemo(() => {
    const set = new Set<string>();
    channelMembers.forEach((m) => m.name && set.add(m.name));
    conversations.forEach((c) => c.name && set.add(c.name));
    if (currentUserName) set.add(currentUserName);
    return Array.from(set);
  }, [channelMembers, conversations, currentUserName]);

  // Filtered members matching the @query
  const filteredMentionMembers = useMemo(() => {
    if (!isMentionOpen) return [];
    const q = mentionQuery.toLowerCase().trim();
    let pool = [...availableMentionMembers];

    if (q) {
      pool = pool.filter((m) => {
        const name = (m.name || '').toLowerCase();
        const role = (m.role?.name || '').toLowerCase();
        const dept = (m.department?.name || '').toLowerCase();
        return name.includes(q) || role.includes(q) || dept.includes(q);
      });
    }

    return pool
      .sort((a, b) => {
        const aStarts = (a.name || '').toLowerCase().startsWith(q);
        const bStarts = (b.name || '').toLowerCase().startsWith(q);
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return (a.name || '').localeCompare(b.name || '');
      })
      .slice(0, 15);
  }, [isMentionOpen, mentionQuery, availableMentionMembers]);

  // Ensure selection index is within bounds
  useEffect(() => {
    if (mentionSelectedIndex >= filteredMentionMembers.length) {
      setMentionSelectedIndex(Math.max(0, filteredMentionMembers.length - 1));
    }
  }, [filteredMentionMembers.length, mentionSelectedIndex]);

  // Check for @mention trigger on input change or cursor movement
  const checkMentionTrigger = (text: string, cursorPosition?: number) => {
    const cursorPos = cursorPosition ?? (chatInputRef.current?.selectionStart ?? text.length);
    const textBeforeCursor = text.slice(0, cursorPos);

    const match = textBeforeCursor.match(/(?:^|\s)@([^\s@]*)$/);

    if (match) {
      const query = match[1];
      const atIndex = textBeforeCursor.lastIndexOf('@');
      setMentionQuery(query);
      setMentionStartIndex(atIndex);
      setIsMentionOpen(true);
      setMentionSelectedIndex(0);
    } else {
      setIsMentionOpen(false);
      setMentionQuery('');
      setMentionStartIndex(-1);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setChatInput(val);
    checkMentionTrigger(val, e.target.selectionStart ?? undefined);
  };

  const selectMention = (member: any) => {
    if (!member) return;

    const beforeAt = chatInput.slice(0, mentionStartIndex);
    const afterCursor = chatInput.slice(
      mentionStartIndex + 1 + mentionQuery.length
    );

    const insertName = `@${member.name} `;
    const newChatInput = `${beforeAt}${insertName}${afterCursor}`;

    setChatInput(newChatInput);
    setIsMentionOpen(false);
    setMentionQuery('');
    setMentionStartIndex(-1);

    setTimeout(() => {
      if (chatInputRef.current) {
        const newCursorPos = beforeAt.length + insertName.length;
        chatInputRef.current.focus();
        chatInputRef.current.setSelectionRange(newCursorPos, newCursorPos);
      }
    }, 10);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isMentionOpen && filteredMentionMembers.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionSelectedIndex((prev) => (prev + 1) % filteredMentionMembers.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionSelectedIndex(
          (prev) => (prev - 1 + filteredMentionMembers.length) % filteredMentionMembers.length
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        selectMention(filteredMentionMembers[mentionSelectedIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsMentionOpen(false);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Close mention popup on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        isMentionOpen &&
        mentionListRef.current &&
        !mentionListRef.current.contains(e.target as Node) &&
        chatInputRef.current &&
        !chatInputRef.current.contains(e.target as Node)
      ) {
        setIsMentionOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMentionOpen]);

  const handleShowMembers = () => {
    fetchChannelMembers();
    setShowMembersDialog(true);
  };

  const handleStartDirectChat = (member: any) => {
    const existing = conversations.find(c => c.id === member.id);
    const target = existing || {
      id: member.id,
      name: member.name,
      email: member.email,
      avatarUrl: member.avatarUrl,
      role: member.role,
      department: member.department,
      unreadCount: 0,
      hasHistory: false
    };
    handleSelectDirectUser(target);
    setShowMembersDialog(false);
  };

  // Filter conversations for the Direct Messages sidebar
  const filteredConversations = conversations.filter(m => {
    if (!memberSearch.trim()) return true;
    const q = memberSearch.toLowerCase();
    return (
      m.name?.toLowerCase().includes(q) ||
      m.role?.name?.toLowerCase().includes(q) ||
      m.department?.name?.toLowerCase().includes(q) ||
      m.email?.toLowerCase().includes(q)
    );
  });

  // Filter members for New Direct Message directory modal
  const departmentOptions = ['ALL', ...Array.from(new Set(conversations.map(c => c.department?.name).filter(Boolean) as string[]))];

  const modalFilteredMembers = conversations.filter(m => {
    const matchesDept = dmFilterDept === 'ALL' || m.department?.name === dmFilterDept;
    if (!matchesDept) return false;
    if (!dmModalSearch.trim()) return true;
    const q = dmModalSearch.toLowerCase();
    return (
      m.name?.toLowerCase().includes(q) ||
      m.role?.name?.toLowerCase().includes(q) ||
      m.department?.name?.toLowerCase().includes(q) ||
      m.email?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="h-[calc(100vh-120px)] flex flex-col max-w-[1500px] mx-auto relative">
      {/* Top Floating Toast Notification for Incoming DMs */}
      {recentToast && (
        <div 
          onClick={() => {
            handleSelectDirectUser(recentToast.member);
            setRecentToast(null);
          }}
          className="fixed bottom-6 right-6 z-[120] bg-white border border-[#CC9630]/60 shadow-2xl rounded-2xl p-4 flex items-center gap-3.5 cursor-pointer hover:scale-[1.02] transition-all animate-in slide-in-from-bottom-4 duration-300 max-w-sm"
        >
          <div className="h-10 w-10 rounded-full bg-gradient-to-br from-[#CC9630] to-[#B3832A] text-white flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
            {recentToast.senderName.substring(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h5 className="font-bold text-xs text-gray-900 truncate">New message from {recentToast.senderName}</h5>
              <span className="text-[10px] text-amber-700 font-semibold shrink-0">Just now</span>
            </div>
            <p className="text-xs text-gray-600 truncate mt-0.5">{recentToast.text}</p>
          </div>
          <Button size="sm" className="h-7 px-2.5 text-xs bg-[#CC9630] hover:bg-[#B3832A] text-white shrink-0 shadow-xs">
            Open
          </Button>
        </div>
      )}

      {/* Top Header */}
      <div className="mb-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-400 text-white flex items-center justify-center shadow-md">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Chat</h1>
            <p className="text-xs text-gray-500 font-medium">Real-time team & management communication with files & media sharing</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            fetchMessages(chatType, activeChatGroup, selectedDirectUser?.id, true);
            fetchConversations(false);
          }}
          className="h-8 gap-2 border-gray-200/80 bg-white/60 hover:bg-white text-gray-600 text-xs shadow-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Main Chat Container */}
      <div className="flex-1 min-h-0 bg-white/50 backdrop-blur-md rounded-2xl border border-white/60 shadow-lg flex overflow-hidden">
        {/* Left Sidebar - Channels & Direct Messages */}
        <div className="w-80 border-r border-gray-200/60 p-4 flex flex-col shrink-0 bg-white/40 overflow-hidden">
          {/* Section: Channels */}
          <div className="mb-5 shrink-0">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 px-2 mb-2 flex items-center justify-between">
              <span>Channels</span>
            </h3>
            
            <div className="space-y-1.5">
              <button
                onClick={() => handleSwitchToChannel('team')}
                className={`w-full flex items-center gap-3 p-2.5 rounded-xl transition-all text-left ${
                  chatType === 'channel' && activeChatGroup === 'team'
                    ? 'bg-[#CC9630]/15 border border-[#CC9630]/30 shadow-xs'
                    : 'hover:bg-white/60 border border-transparent'
                }`}
              >
                <div className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 shadow-xs ${
                  chatType === 'channel' && activeChatGroup === 'team'
                    ? 'bg-gradient-to-br from-[#CC9630] to-[#B3832A] text-white' 
                    : 'bg-gray-100 text-gray-600'
                }`}>
                  <Users className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-bold text-sm text-gray-900 truncate">Team Chat Group</h4>
                  <p className="text-xs text-gray-500 truncate">
                    {departmentName ? `${departmentName} team discussions` : 'General team discussions'}
                  </p>
                </div>
              </button>

              {canAccessManagementChat && (
                <button
                  onClick={() => handleSwitchToChannel('management')}
                  className={`w-full flex items-center gap-3 p-2.5 rounded-xl transition-all text-left ${
                    chatType === 'channel' && activeChatGroup === 'management'
                      ? 'bg-[#CC9630]/15 border border-[#CC9630]/30 shadow-xs'
                      : 'hover:bg-white/60 border border-transparent'
                  }`}
                >
                  <div className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 shadow-xs ${
                    chatType === 'channel' && activeChatGroup === 'management'
                      ? 'bg-gradient-to-br from-[#CC9630] to-[#B3832A] text-white' 
                      : 'bg-gray-100 text-gray-600'
                  }`}>
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-sm text-gray-900 truncate">Management Chat</h4>
                    <p className="text-xs text-gray-500 truncate">Managers & leadership only</p>
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* Section: Direct Messages (Available to All Staff) */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="flex items-center justify-between px-2 mb-2 shrink-0">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                <Lock className="h-3 w-3 text-amber-600" />
                <span>Direct Messages</span>
              </h3>
              <div className="flex items-center gap-1.5">
                {totalUnreadDms > 0 ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#CC9630] text-white shadow-xs animate-pulse">
                    {totalUnreadDms} new
                  </span>
                ) : (
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-gray-200/70 text-gray-600">
                    {conversations.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowNewDmModal(true)}
                  className="h-6 px-2 rounded-lg bg-[#CC9630]/15 hover:bg-[#CC9630] hover:text-white text-[#CC9630] text-[11px] font-semibold flex items-center gap-1 transition-all border border-[#CC9630]/30 shadow-xs cursor-pointer"
                  title="Message any individual colleague"
                >
                  <Plus className="h-3 w-3" />
                  <span>New Chat</span>
                </button>
              </div>
            </div>

            {/* Member Search filter */}
            <div className="px-1 mb-2 shrink-0">
              <div className="relative">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search member to message..."
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 text-xs rounded-lg bg-white/70 border border-gray-200/80 focus:border-[#CC9630] focus:ring-1 focus:ring-[#CC9630] outline-none"
                />
              </div>
            </div>

            {/* Members & Conversations List */}
            <div className="space-y-1 overflow-y-auto flex-1 pr-1">
              {filteredConversations.length === 0 ? (
                <div className="text-center py-6 px-2">
                  <p className="text-xs text-gray-400 italic mb-2">
                    {memberSearch ? 'No matching members found.' : 'No members available.'}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowNewDmModal(true)}
                    className="h-7 text-xs border-[#CC9630]/40 text-[#CC9630] hover:bg-amber-50"
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    Browse All Members
                  </Button>
                </div>
              ) : (
                filteredConversations.map((member) => {
                  const isSelected = chatType === 'direct' && selectedDirectUser?.id === member.id;
                  const initials = member.name?.substring(0, 2).toUpperCase() || 'U';
                  const hasUnread = (member.unreadCount || 0) > 0;
                  
                  // Construct preview snippet
                  let lastMsgSnippet = '';
                  if (member.lastMessage) {
                    const isSender = member.lastMessage.senderId === currentUserId;
                    const prefix = isSender ? 'You: ' : '';
                    if (member.lastMessage.text) {
                      lastMsgSnippet = prefix + member.lastMessage.text;
                    } else if (member.lastMessage.fileType === 'image') {
                      lastMsgSnippet = prefix + '📎 Image';
                    } else if (member.lastMessage.fileName) {
                      lastMsgSnippet = prefix + '📄 ' + member.lastMessage.fileName;
                    } else {
                      lastMsgSnippet = prefix + '📎 Attachment';
                    }
                  } else {
                    lastMsgSnippet = member.department?.name 
                      ? `${member.department.name} • ${member.role?.name || 'Staff'}`
                      : (member.role?.name || 'Staff');
                  }

                  return (
                    <button
                      key={member.id}
                      onClick={() => handleSelectDirectUser(member)}
                      className={`w-full flex items-center gap-2.5 p-2 rounded-xl transition-all text-left relative group ${
                        isSelected
                          ? 'bg-[#CC9630]/20 border border-[#CC9630]/40 shadow-xs'
                          : hasUnread
                          ? 'bg-amber-100/70 border border-amber-300 hover:bg-amber-100 shadow-xs'
                          : 'hover:bg-white/60 border border-transparent'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <div className={`h-8 w-8 rounded-full flex items-center justify-center font-bold text-xs shadow-xs ${
                          isSelected
                            ? 'bg-gradient-to-br from-[#CC9630] to-[#B3832A] text-white'
                            : hasUnread
                            ? 'bg-gradient-to-br from-amber-600 to-amber-700 text-white ring-2 ring-amber-400'
                            : 'bg-gradient-to-br from-amber-400 to-amber-600 text-white'
                        }`}>
                          {initials}
                        </div>
                        <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white"></span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <h4 className={`text-xs truncate ${hasUnread ? 'font-bold text-gray-900' : isSelected ? 'font-bold text-gray-900' : 'font-semibold text-gray-800'}`}>
                            {member.name}
                          </h4>
                          {member.lastMessage && (
                            <span className={`text-[10px] shrink-0 ${hasUnread ? 'font-bold text-[#CC9630]' : 'text-gray-400'}`}>
                              {formatRelativeTime(member.lastMessage.createdAt)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <p className={`text-[11px] truncate flex-1 ${hasUnread ? 'font-semibold text-gray-900' : 'text-gray-500'}`}>
                            {lastMsgSnippet}
                          </p>
                          {hasUnread && (
                            <span className="h-4 min-w-4 px-1.5 rounded-full bg-[#CC9630] text-white font-bold text-[10px] flex items-center justify-center shrink-0 shadow-xs animate-pulse">
                              {member.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Quick Trigger Button to Message Anyone */}
          <button
            type="button"
            onClick={() => setShowNewDmModal(true)}
            className="mt-3 p-2.5 rounded-xl bg-gradient-to-r from-amber-50 to-amber-100/70 border border-amber-200/80 hover:border-[#CC9630] hover:shadow-xs text-left transition-all shrink-0 flex items-center justify-between gap-2 group cursor-pointer"
          >
            <div className="min-w-0">
              <span className="font-bold text-xs text-amber-900 flex items-center gap-1.5">
                <MessageSquarePlus className="h-3.5 w-3.5 text-[#CC9630]" />
                Message Someone
              </span>
              <p className="text-[10.5px] text-amber-800/80 truncate mt-0.5">
                1-on-1 private chat with any colleague
              </p>
            </div>
            <div className="h-6 w-6 rounded-full bg-[#CC9630] group-hover:scale-110 text-white flex items-center justify-center shrink-0 transition-transform shadow-xs">
              <Plus className="h-3.5 w-3.5" />
            </div>
          </button>
        </div>

        {/* Message Feed & Input Area */}
        <div className="flex-1 flex flex-col min-w-0 h-full bg-slate-50/30">
          {/* Chat Room Header */}
          <div className="p-4 border-b border-gray-200/60 bg-white/70 backdrop-blur-sm flex items-center justify-between shrink-0">
            {chatType === 'channel' ? (
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-gradient-to-br from-[#CC9630] to-[#B3832A] text-white flex items-center justify-center shadow-xs">
                  {activeChatGroup === 'management' ? <ShieldCheck className="h-5 w-5" /> : <Users className="h-5 w-5" />}
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 leading-tight">
                    {activeChatGroup === 'team' ? `Team Chat Group (${departmentName})` : 'Management Chat Group'}
                  </h3>
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 font-semibold">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    {activeChatGroup === 'team' ? `${departmentName} Active` : 'Channel Active'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <div className="relative">
                  <div className="h-10 w-10 rounded-full bg-gradient-to-br from-amber-500 to-amber-700 text-white flex items-center justify-center font-bold text-sm shadow-xs">
                    {selectedDirectUser?.name?.substring(0, 2).toUpperCase() || 'U'}
                  </div>
                  <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white"></span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-gray-900 leading-tight">
                      {selectedDirectUser?.name || 'Direct Message'}
                    </h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                      1-on-1 Direct Chat
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 font-medium">
                    {selectedDirectUser?.role?.name || ''} {selectedDirectUser?.department?.name ? `• ${selectedDirectUser.department.name}` : ''}
                  </p>
                </div>
              </div>
            )}

            {chatType === 'channel' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={handleShowMembers}
                className="h-8 gap-2 border-gray-200 bg-white hover:bg-amber-50/50 text-gray-700 text-xs shadow-xs"
                title="View Group Members"
              >
                <User className="h-3.5 w-3.5 text-[#CC9630]" />
                View Members
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowNewDmModal(true)}
                  className="h-8 gap-1.5 border-[#CC9630]/40 bg-amber-50/60 hover:bg-[#CC9630] hover:text-white text-[#966315] text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                  title="Choose another person to message"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5 text-[#CC9630]" />
                  <span>Message Someone Else</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleSwitchToChannel('team')}
                  className="h-8 gap-1.5 border-gray-200 bg-white hover:bg-amber-50/50 text-gray-700 text-xs shadow-xs cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5 text-[#CC9630]" />
                  Back to Team Chat
                </Button>
              </div>
            )}
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {isLoading && chatMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                <RefreshCw className="h-5 w-5 animate-spin mr-2 text-[#CC9630]" />
                Loading conversations...
              </div>
            ) : chatMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-gray-400 gap-2">
                <div className="h-12 w-12 rounded-full bg-amber-100/60 text-[#CC9630] flex items-center justify-center">
                  {chatType === 'direct' ? <MessageCircle className="h-6 w-6" /> : <Smile className="h-6 w-6" />}
                </div>
                <p className="font-semibold text-gray-600">
                  {chatType === 'direct' 
                    ? `No messages yet with ${selectedDirectUser?.name || 'this member'}`
                    : 'No messages yet'}
                </p>
                <p className="text-xs text-gray-400">
                  {chatType === 'direct'
                    ? 'Send a direct message or share documents & images!'
                    : 'Say hello or share documents & images with your team!'}
                </p>
              </div>
            ) : (
              chatMessages.map((msg, i) => {
                const isYou = msg.sender?.id === currentUserId;
                return (
                  <div 
                    key={msg.id || i} 
                    className={`flex flex-col max-w-[75%] ${isYou ? 'ml-auto items-end' : 'mr-auto items-start'}`}
                  >
                    <span className="text-[11px] font-medium text-gray-400 mb-1 px-1">
                      {isYou ? 'You' : (msg.sender?.name || 'User')} • {msg.createdAt ? format(new Date(msg.createdAt), 'h:mm a') : ''}
                    </span>
                    <div 
                      className={`p-3.5 rounded-2xl text-sm shadow-xs break-words max-w-full ${
                        isYou 
                          ? 'bg-gradient-to-r from-[#CC9630] to-[#B3832A] text-white rounded-br-xs shadow-amber-900/10' 
                          : 'bg-white border border-gray-200/70 text-gray-800 rounded-bl-xs shadow-xs'
                      }`}
                    >
                      {/* Image Attachment */}
                      {msg.fileUrl && msg.fileType === 'image' && (
                        <div className="mb-2">
                          <div 
                            className="relative group rounded-xl overflow-hidden max-h-72 max-w-sm border border-black/10 bg-black/5 cursor-pointer shadow-xs"
                            onClick={() => setPreviewModalImage(msg.fileUrl)}
                          >
                            <img 
                              src={msg.fileUrl} 
                              alt={msg.fileName || 'Shared image'} 
                              className="w-full h-auto object-cover max-h-72 transition-transform duration-200 group-hover:scale-[1.02]"
                            />
                            <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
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
                            <div className={`text-[11px] mt-1.5 flex items-center justify-between gap-2 ${isYou ? 'text-amber-100/90' : 'text-gray-500'}`}>
                              <span className="truncate max-w-[220px] font-medium">{msg.fileName}</span>
                              {msg.fileSize ? <span>{formatFileSize(msg.fileSize)}</span> : null}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Document Attachment */}
                      {msg.fileUrl && msg.fileType === 'document' && (
                        <div className="mb-2">
                          <div 
                            className={`flex items-center gap-3 p-2.5 rounded-xl border transition-all ${
                              isYou 
                                ? 'bg-black/10 border-white/20 text-white' 
                                : 'bg-gray-50/90 border-gray-200 text-gray-900'
                            }`}
                          >
                            <div className="p-2 rounded-lg bg-white shadow-xs shrink-0">
                              {getDocumentIcon(msg.fileName)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-xs truncate max-w-[200px]" title={msg.fileName || 'Document'}>
                                {msg.fileName || 'Document'}
                              </p>
                              <p className={`text-[10px] ${isYou ? 'text-amber-100/80' : 'text-gray-500'}`}>
                                {formatFileSize(msg.fileSize) || 'Document'}
                              </p>
                            </div>
                            <a
                              href={msg.fileUrl}
                              download={msg.fileName || 'document'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`p-2 rounded-lg transition-all shrink-0 ${
                                isYou 
                                  ? 'bg-white/20 hover:bg-white/30 text-white' 
                                  : 'bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 shadow-xs'
                              }`}
                              title="Download document"
                            >
                              <Download className="h-4 w-4" />
                            </a>
                          </div>
                        </div>
                      )}

                      {/* Message Text */}
                      {msg.text && (
                        <p className="whitespace-pre-wrap">{renderMessageWithMentions(msg.text, isYou, knownMemberNames)}</p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Message Input Bar */}
          <div className="p-4 border-t border-gray-200/60 bg-white/70 backdrop-blur-sm shrink-0">
            {/* Attachment Preview Chip if a file is staged */}
            {selectedFile && (
              <div className="mb-2 px-3 py-2 bg-amber-50/90 border border-amber-200/80 rounded-xl flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-2 duration-150">
                <div className="flex items-center gap-2.5 min-w-0">
                  {filePreviewUrl ? (
                    <div className="h-10 w-10 rounded-lg overflow-hidden border border-amber-200 bg-white shrink-0">
                      <img src={filePreviewUrl} alt="Preview" className="h-full w-full object-cover" />
                    </div>
                  ) : (
                    <div className="h-10 w-10 rounded-lg bg-white border border-amber-200 flex items-center justify-center shrink-0">
                      {getDocumentIcon(selectedFile.name)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-200/70 text-amber-900 uppercase">
                        {selectedFile.type.startsWith('image/') ? 'Image' : 'Document'}
                      </span>
                      <p className="text-xs font-semibold text-gray-900 truncate max-w-[260px]">{selectedFile.name}</p>
                    </div>
                    <p className="text-[11px] text-gray-500">{formatFileSize(selectedFile.size)}</p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleRemoveSelectedFile}
                  className="h-7 w-7 text-gray-400 hover:text-gray-700 hover:bg-amber-100 rounded-full shrink-0"
                  title="Remove attachment"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}

            {/* Hidden File Input */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar"
              className="hidden"
            />

            <div className="relative">
              {/* WhatsApp-style @mention dropdown popup */}
              {isMentionOpen && filteredMentionMembers.length > 0 && (
                <div 
                  ref={mentionListRef}
                  className="absolute bottom-full mb-3 left-0 right-0 sm:right-auto sm:w-96 max-h-72 bg-white/98 backdrop-blur-md rounded-2xl shadow-[0_16px_40px_rgba(0,0,0,0.18)] border border-amber-200/90 overflow-hidden z-50 animate-in fade-in slide-in-from-bottom-2 duration-150 flex flex-col"
                >
                  {/* WhatsApp-style Header */}
                  <div className="px-3.5 py-2.5 bg-gradient-to-r from-amber-50 via-orange-50/50 to-white border-b border-amber-100 flex items-center justify-between text-xs font-bold text-[#8B641B]">
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-[#CC9630]/20 text-[#8B641B] flex items-center justify-center font-black text-xs">
                        @
                      </span>
                      <span>Tag a member</span>
                    </div>
                    <span className="text-[11px] text-gray-500 font-normal">
                      {filteredMentionMembers.length} {filteredMentionMembers.length === 1 ? 'member' : 'members'}
                    </span>
                  </div>

                  {/* Scrollable Members List */}
                  <div className="overflow-y-auto max-h-60 p-1.5 divide-y divide-gray-50">
                    {filteredMentionMembers.map((member, idx) => {
                      const isSelected = idx === mentionSelectedIndex;
                      const initials = member.name
                        ? member.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()
                        : 'U';

                      return (
                        <div
                          key={member.id}
                          onMouseDown={(e) => {
                            e.preventDefault(); // Don't blur input
                            selectMention(member);
                          }}
                          onMouseEnter={() => setMentionSelectedIndex(idx)}
                          className={`flex items-center gap-3 px-3 py-2 rounded-xl cursor-pointer transition-all ${
                            isSelected 
                              ? 'bg-amber-100/90 text-gray-900 font-medium shadow-2xs' 
                              : 'hover:bg-amber-50/70 text-gray-800'
                          }`}
                        >
                          {/* Avatar / Initials */}
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.name}
                              className="w-8 h-8 rounded-full object-cover shrink-0 border border-amber-200"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#CC9630] to-[#E6B85C] text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-2xs">
                              {initials}
                            </div>
                          )}

                          {/* Member Details */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-sm font-semibold text-gray-900 truncate">
                                {member.name}
                              </span>
                              {member.role?.name && (
                                <span className="text-[10px] uppercase font-bold text-[#8B641B] bg-amber-100/90 px-1.5 py-0.5 rounded-sm shrink-0">
                                  {member.role.name.replace(/_/g, ' ')}
                                </span>
                              )}
                            </div>
                            {member.department?.name && (
                              <p className="text-[11px] text-gray-500 truncate">
                                {member.department.name}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 bg-white rounded-full p-1.5 pl-3 border border-gray-200/80 shadow-xs focus-within:border-[#CC9630] focus-within:ring-2 focus-within:ring-[#CC9630]/20 transition-all">
                {/* Attachment Picker Button */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 w-8 flex items-center justify-center text-gray-400 hover:text-[#CC9630] hover:bg-amber-50 rounded-full shrink-0 transition-colors"
                  title="Attach Document or Image (up to 150MB)"
                >
                  <Paperclip className="h-4 w-4" />
                </button>

                {/* Tag / Mention quick button */}
                <button
                  type="button"
                  onClick={() => {
                    const newText = chatInput ? `${chatInput} @` : '@';
                    setChatInput(newText);
                    checkMentionTrigger(newText, newText.length);
                    setTimeout(() => {
                      chatInputRef.current?.focus();
                    }, 10);
                  }}
                  className={`h-8 w-8 flex items-center justify-center rounded-full shrink-0 transition-colors font-bold text-sm ${
                    isMentionOpen
                      ? 'text-[#CC9630] bg-amber-100/80'
                      : 'text-gray-400 hover:text-[#CC9630] hover:bg-amber-50'
                  }`}
                  title="Tag a member (@)"
                >
                  <AtSign className="h-4 w-4" />
                </button>

                <input
                  ref={chatInputRef}
                  type="text"
                  placeholder={
                    selectedFile
                      ? `Add a caption (optional)...`
                      : chatType === 'direct'
                      ? `Message ${selectedDirectUser?.name || 'member'}... (Type @ to mention)`
                      : `Message #${activeChatGroup === 'team' ? 'team-chat' : 'management-chat'}... (Type @ to mention)`
                  }
                  value={chatInput}
                  onChange={handleInputChange}
                  onClick={(e) => checkMentionTrigger(chatInput, e.currentTarget.selectionStart ?? undefined)}
                  onKeyUp={(e) => {
                    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                      checkMentionTrigger(chatInput, e.currentTarget.selectionStart ?? undefined);
                    }
                  }}
                  onKeyDown={handleInputKeyDown}
                  className="flex-1 bg-transparent outline-none text-sm text-gray-800 placeholder-gray-400 px-2"
                />

                <Button
                  onClick={handleSendMessage}
                  disabled={(!chatInput.trim() && !selectedFile) || isSending || isUploading}
                  size="icon"
                  className="h-9 w-9 rounded-full bg-gradient-to-r from-[#CC9630] to-[#B3832A] hover:opacity-90 text-white shrink-0 shadow-sm disabled:opacity-40"
                >
                  {isSending || isUploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {previewModalImage && (
        <div 
          className="fixed inset-0 z-[130] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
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

      {/* Group Members Dialog */}
      {showMembersDialog && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/30 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white/95 backdrop-blur-xl w-full max-w-md rounded-2xl p-6 shadow-2xl border border-gray-200 relative animate-in zoom-in-95 duration-200">
            <Button 
              variant="ghost" 
              size="icon" 
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-full"
              onClick={() => setShowMembersDialog(false)}
            >
              <X className="h-4 w-4" />
            </Button>
            
            <div className="flex items-center gap-3 mb-6">
              <div className="h-10 w-10 rounded-full bg-amber-100 text-[#CC9630] flex items-center justify-center font-bold">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">Group Members</h2>
                <p className="text-xs text-gray-500 font-medium">
                  {activeChatGroup === 'team' ? `Team Chat Group • ${departmentName}` : 'Management Chat Group'}
                </p>
              </div>
            </div>

            <div className="max-h-[350px] overflow-y-auto space-y-2 pr-1">
              {channelMembers.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6 italic">No members found.</p>
              ) : (
                channelMembers.map((member) => {
                  const isYou = member.id === currentUserId;
                  const initials = member.name?.charAt(0).toUpperCase() || 'U';

                  return (
                    <div 
                      key={member.id} 
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-gray-50/70 border border-gray-200/50 hover:bg-amber-50/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-9 w-9 rounded-full bg-gradient-to-br from-[#CC9630] to-[#B3832A] flex items-center justify-center text-white font-bold text-xs shadow-xs shrink-0">
                          {initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-semibold text-gray-900 truncate">
                            {member.name} {isYou ? <span className="text-xs text-gray-400 font-normal">(You)</span> : ''}
                          </h4>
                          <p className="text-xs text-[#A47148] font-medium truncate">{member.role?.name}</p>
                          {member.department?.name && activeChatGroup === 'management' && (
                            <p className="text-[10px] text-gray-500 truncate">{member.department.name}</p>
                          )}
                        </div>
                      </div>

                      {/* 1-on-1 Chat button in modal (Available for all staff) */}
                      {!isYou && (
                        <Button
                          size="sm"
                          onClick={() => handleStartDirectChat(member)}
                          className="h-7 px-3 text-xs font-semibold bg-[#CC9630] hover:bg-[#B3832A] text-white shrink-0 shadow-xs"
                        >
                          <MessageCircle className="h-3 w-3 mr-1" />
                          Chat
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Direct Message Modal - Browse & Message Any Colleague */}
      {showNewDmModal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/40 backdrop-blur-sm animate-in fade-in duration-200 p-4">
          <div className="bg-white/95 backdrop-blur-xl w-full max-w-lg rounded-2xl p-6 shadow-2xl border border-gray-200/80 relative animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh]">
            <Button 
              variant="ghost" 
              size="icon" 
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-full cursor-pointer"
              onClick={() => {
                setShowNewDmModal(false);
                setDmModalSearch('');
                setDmFilterDept('ALL');
              }}
            >
              <X className="h-4 w-4" />
            </Button>
            
            <div className="flex items-center gap-3 mb-4 shrink-0">
              <div className="h-10 w-10 rounded-full bg-gradient-to-br from-[#CC9630] to-[#B3832A] text-white flex items-center justify-center font-bold shadow-xs">
                <MessageSquarePlus className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-gray-900">Direct Message Any Member</h2>
                <p className="text-xs text-gray-500 font-medium">
                  Select any colleague across the organization for private 1-on-1 chat
                </p>
              </div>
            </div>

            {/* Search Input */}
            <div className="relative mb-3 shrink-0">
              <Search className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
              <input
                type="text"
                autoFocus
                placeholder="Search by name, role, department or email..."
                value={dmModalSearch}
                onChange={(e) => setDmModalSearch(e.target.value)}
                className="w-full h-10 pl-9 pr-3 text-sm rounded-xl bg-gray-50 border border-gray-200 focus:border-[#CC9630] focus:ring-2 focus:ring-[#CC9630]/20 outline-none transition-all"
              />
            </div>

            {/* Department Filter Chips */}
            {departmentOptions.length > 2 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-2.5 mb-2 shrink-0 scrollbar-none text-xs">
                {departmentOptions.map(dept => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setDmFilterDept(dept)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                      dmFilterDept === dept
                        ? 'bg-[#CC9630] text-white shadow-xs'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {dept === 'ALL' ? `All Members (${conversations.length})` : dept}
                  </button>
                ))}
              </div>
            )}

            {/* Members Directory List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[220px]">
              {modalFilteredMembers.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <User className="h-10 w-10 mx-auto mb-2 opacity-30 text-gray-400" />
                  <p className="text-sm font-medium">No members found matching your search</p>
                  <p className="text-xs text-gray-400 mt-1">Try another name, role, or department filter</p>
                </div>
              ) : (
                modalFilteredMembers.map((member) => {
                  const initials = member.name?.substring(0, 2).toUpperCase() || 'U';
                  const isSelected = chatType === 'direct' && selectedDirectUser?.id === member.id;
                  
                  return (
                    <div
                      key={member.id}
                      onClick={() => {
                        handleSelectDirectUser(member);
                        setShowNewDmModal(false);
                        setDmModalSearch('');
                      }}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl ${
                        isSelected 
                          ? 'bg-amber-50/80 border-[#CC9630]/60 ring-1 ring-[#CC9630]/20' 
                          : 'bg-white border-gray-200/70'
                      } hover:border-[#CC9630]/60 hover:bg-amber-50/40 cursor-pointer transition-all shadow-xs group`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <div className="h-10 w-10 rounded-full bg-gradient-to-br from-[#CC9630] to-[#B3832A] text-white flex items-center justify-center font-bold text-xs shadow-xs">
                            {initials}
                          </div>
                          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white"></span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-semibold text-gray-900 group-hover:text-[#CC9630] transition-colors truncate">
                              {member.name}
                            </h4>
                            {member.hasHistory && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800 font-medium">
                                Active Chat
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 truncate">
                            {member.department?.name ? `${member.department.name} • ` : ''}
                            {member.role?.name?.replace(/_/g, ' ') || 'Staff'}
                          </p>
                          <p className="text-[11px] text-gray-400 truncate">{member.email}</p>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        className="h-8 px-3.5 text-xs font-semibold bg-[#CC9630] hover:bg-[#B3832A] text-white shrink-0 shadow-xs cursor-pointer"
                      >
                        <MessageCircle className="h-3.5 w-3.5 mr-1" />
                        Chat
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
