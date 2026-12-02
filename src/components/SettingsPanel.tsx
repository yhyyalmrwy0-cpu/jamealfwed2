import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Download, Upload, Cloud, RefreshCw, Bell, User, Mail, ShieldCheck, ExternalLink, HelpCircle, Check, AlertTriangle, Play, Smartphone, Copy, Key, Lock, Unlock, Trash2, Folder, FolderPlus, FolderSync, X, Wifi, Bluetooth, Radio, Activity, CheckCircle, XCircle, ChevronDown, Eye, Tag, MessageCircle, FileText, Palette, Sun, Moon, Monitor, BookOpen, Type, RotateCcw, Search, Sparkles } from 'lucide-react';
import { AppSettings, AppThemeType, ColorModeType, Benefit, ScientificQuery, CATEGORIES } from '../types';
import { exportBenefitsToPDF, exportBenefitsToWord, formatToHijriAndGregorian, createBackupDataString, restoreControlPanelData, saveBackupHistorySafely, exportBackupFile, normalizeArabicText } from '../utils';
import { AndroidBackupModal } from './AndroidBackupModal';
import { 
  listGoogleDriveBackups, 
  uploadToGoogleDrive, 
  downloadFromGoogleDrive, 
  deleteFromGoogleDrive 
} from '../utils/googleDrive';
import { AppLogo } from './AppLogo';
import { RequestCodeModal } from './RequestCodeModal';
import { getApiUrl } from '../utils/api';

const ENCRYPT_MAP: Record<string, string> = {
  'A': 'X', 'B': 'Y', 'C': 'Z', 'D': 'W', 'E': 'V', 'F': 'U', 'G': 'T', 'H': 'S', 'I': 'R', 'J': 'Q',
  'K': 'P', 'L': 'O', 'M': 'N', 'N': 'M', 'O': 'L', 'P': 'K', 'Q': 'J', 'R': 'I', 'S': 'H', 'T': 'G',
  'U': 'F', 'V': 'E', 'W': 'D', 'X': 'C', 'Y': 'B', 'Z': 'A',
  '0': '9', '1': '8', '2': '7', '3': '6', '4': '5', '5': '4', '6': '3', '7': '2', '8': '1', '9': '0'
};

const DECRYPT_MAP: Record<string, string> = {};
Object.entries(ENCRYPT_MAP).forEach(([key, val]) => {
  DECRYPT_MAP[val] = key;
});

function getOrCreateDeviceSeed(): string {
  if (typeof window === 'undefined') return 'SEED2026';
  let seed = localStorage.getItem('abuosid_device_seed');
  if (!seed) {
    seed = Math.random().toString(36).substring(2, 10).toUpperCase();
    localStorage.setItem('abuosid_device_seed', seed);
  }
  return seed;
}

function getEncryptedRequestCode(seed: string): string {
  const encrypted = seed.split('').map(char => {
    const upper = char.toUpperCase();
    return ENCRYPT_MAP[upper] || char;
  }).join('');
  return `REQ-${encrypted}`;
}

function decryptRequestCode(reqCode: string): string {
  const clean = reqCode.replace('REQ-', '').trim().toUpperCase();
  const decrypted = clean.split('').map(char => {
    return DECRYPT_MAP[char] || char;
  }).join('');
  return decrypted;
}

function deriveActivationCode(seed: string): string {
  let hash = 0;
  const salt = "ABU_OSID_OFFLINE_SECRET_2026_GOLD";
  const combined = seed + salt;
  for (let i = 0; i < combined.length; i++) {
    hash = (hash << 5) - hash + combined.charCodeAt(i);
    hash |= 0; // Convert to 32bit integer
  }
  const part1 = Math.abs(hash).toString(36).substring(0, 4).toUpperCase();
  const part2 = Math.abs(hash >> 3).toString(36).substring(0, 4).toUpperCase();
  return `ACT-${part1}-${part2}-${seed}`;
}

interface SettingsPanelProps {
  settings: AppSettings;
  benefits: Benefit[];
  queries: ScientificQuery[];
  onUpdateSettings: (settings: AppSettings) => void;
  onImportData: (data: { benefits: Benefit[]; queries: ScientificQuery[]; programmerName?: string }) => void;
  onRestoreBackup?: (backupDataStr: string) => boolean;
  triggerAutoBackup?: (triggerType: 'on_change' | 'daily' | 'on_exit' | 'manual') => void;
  triggerTestNotification: () => void;
  showToast: (msg: string, type: 'success' | 'info' | 'warning') => void;
  onShowPremiumPromo?: () => void;
  isControlPanelVisible?: boolean;
  onUnlockControlPanel?: () => void;
  onShowWelcome?: () => void;
  activeView?: 'settings' | 'print';
  onInstallApp?: () => void;
  categoriesList?: string[];
  onAddCustomCategory?: (name: string) => boolean;
  onDeleteCustomCategory?: (name: string) => void;
  isP2PReceiveActive?: boolean;
  onToggleP2PReceive?: (active: boolean) => void;
  myPeerId?: string;
  p2pMode?: 'wifi' | 'bluetooth';
  onToggleP2PMode?: (mode: 'wifi' | 'bluetooth') => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  benefits,
  queries,
  onUpdateSettings,
  onImportData,
  onRestoreBackup,
  triggerAutoBackup,
  triggerTestNotification,
  showToast,
  onShowPremiumPromo,
  isControlPanelVisible,
  onUnlockControlPanel,
  onShowWelcome,
  activeView = 'settings',
  onInstallApp,
  categoriesList = [...CATEGORIES],
  onAddCustomCategory,
  onDeleteCustomCategory,
  isP2PReceiveActive = false,
  onToggleP2PReceive,
  myPeerId = '',
  p2pMode = 'wifi',
  onToggleP2PMode,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingBackupAfterLoginRef = useRef<boolean>(false);
  const handleCloudBackupRef = useRef<() => Promise<void>>(async () => {});

  // Long press hold states for the developer profile block
  const [isHoldingDeveloper, setIsHoldingDeveloper] = useState(false);
  const developerTimerRef = useRef<NodeJS.Timeout | null>(null);
  const developerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const developerHoldStartTimeRef = useRef<number>(0);

  // Clean up timers on unmount
  React.useEffect(() => {
    return () => {
      if (developerTimerRef.current) clearTimeout(developerTimerRef.current);
      if (developerIntervalRef.current) clearInterval(developerIntervalRef.current);
    };
  }, []);

  const startHoldDeveloper = (e: React.MouseEvent | React.TouchEvent) => {
    developerHoldStartTimeRef.current = Date.now();
    setIsHoldingDeveloper(true);

    if (developerTimerRef.current) clearTimeout(developerTimerRef.current);

    developerTimerRef.current = setTimeout(() => {
      setIsHoldingDeveloper(false);
      developerTimerRef.current = null;

      if (onUnlockControlPanel) {
        onUnlockControlPanel();
      }
    }, 5000);
  };

  const cancelHoldDeveloper = (e: React.MouseEvent | React.TouchEvent) => {
    if (isHoldingDeveloper) {
      setIsHoldingDeveloper(false);
      if (developerTimerRef.current) clearTimeout(developerTimerRef.current);
      developerTimerRef.current = null;
    }
  };
  
  // Backups History local list
  const [backupsHistory, setBackupsHistory] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem('abuosid_backups_history');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Google Drive connection states
  const [isDriveSyncing, setIsDriveSyncing] = useState(false);
  const [driveConnected, setDriveConnected] = useState(() => {
    try {
      return !!localStorage.getItem('abuosid_google_access_token');
    } catch (e) {
      return false;
    }
  });
  const [lastDriveSync, setLastDriveSync] = useState<string | null>(null);

  const [copiedLink, setCopiedLink] = useState(false);
  const [newCatNameSettings, setNewCatNameSettings] = useState('');

  // Custom PDF Export Options State
  const [pdfStyle, setPdfStyle] = useState<'grid' | 'book'>('grid');
  const [pdfTheme, setPdfTheme] = useState<string>('emerald');
  const [pdfBookTitle, setPdfBookTitle] = useState('خِزانة الفوائد والفرائد العلمية');
  const [pdfAuthorName, setPdfAuthorName] = useState<string>(() => {
    try {
      return localStorage.getItem('abuosid_pdf_author_name') || settings.programmerName || 'طالب العلم الباحث';
    } catch (e) {
      return settings.programmerName || 'طالب العلم الباحث';
    }
  });

  // Save pdfAuthorName to localStorage whenever it changes to keep it persistent and independent
  React.useEffect(() => {
    try {
      localStorage.setItem('abuosid_pdf_author_name', pdfAuthorName);
    } catch (e) {
      console.error(e);
    }
  }, [pdfAuthorName]);

  const [includeCover, setIncludeCover] = useState(true);
  const [pdfCategorySelect, setPdfCategorySelect] = useState<string>('all');
  const [isExportCatOpen, setIsExportCatOpen] = useState(false);
  const [exportCatSearch, setExportCatSearch] = useState('');

  // Foldable Accordion Section States (Default folded/closed)
  const [isPwaBannerOpen, setIsPwaBannerOpen] = useState(false);
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isBackupOpen, setIsBackupOpen] = useState(false);
  const [isWelcomeOpen, setIsWelcomeOpen] = useState(false);
  const [isPwaGuideOpen, setIsPwaGuideOpen] = useState(false);

  // Online Activation States (reconnect-free offline storage once validated)
  const [isActivated, setIsActivated] = useState<boolean>(() => {
    try {
      const activated = localStorage.getItem('abuosid_app_activated') === 'true';
      if (activated) {
        const key = localStorage.getItem('abuosid_activation_key') || '';
        if (!key.trim()) {
          localStorage.setItem('abuosid_activation_key', 'ABU-OSID-VIP-7777');
        }
      }
      return activated;
    } catch (e) {
      return false;
    }
  });
  const [activationKey, setActivationKey] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [userEmail, setUserEmail] = useState(() => {
    try {
      return localStorage.getItem('abuosid_user_email') || '';
    } catch (e) {
      return '';
    }
  });

  const handleEmailChange = (val: string) => {
    setUserEmail(val);
    try {
      localStorage.setItem('abuosid_user_email', val);
    } catch (e) {
      console.error(e);
    }
  };

  // Keep backup function reference fresh
  React.useEffect(() => {
    handleCloudBackupRef.current = handleCloudBackup;
  }, [benefits, queries, userEmail, isActivated, settings.programmerName]);

  // Automatically register user's email on the server as a free subscriber
  React.useEffect(() => {
    const registerUserOnServer = async (emailToReg: string) => {
      if (!emailToReg || !emailToReg.trim()) return;
      try {
        await fetch(getApiUrl('/api/user/register'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email: emailToReg.trim() }),
        });
      } catch (e) {
        console.error("Failed to register free user on server:", e);
      }
    };

    if (userEmail && userEmail.trim()) {
      registerUserOnServer(userEmail);
    }
  }, [userEmail]);


  const [showRequestCodeModal, setShowRequestCodeModal] = useState(false);
  const [showDemoKeys, setShowDemoKeys] = useState(false);
  const [demoKeys] = useState<string[]>([
    "ABU-OSID-PREMIUM-1111",
    "ABU-OSID-PREMIUM-2222",
    "ABU-OSID-PREMIUM-3333",
    "ABU-OSID-PREMIUM-4444"
  ]);

  // Two-times free PDF trial state
  const [freePdfCount, setFreePdfCount] = useState<number>(() => {
    try {
      const countVal = localStorage.getItem('abuosid_free_pdf_count');
      if (countVal !== null) {
        return parseInt(countVal, 10) || 0;
      }
      // Backward compatibility check
      const oldUsed = localStorage.getItem('abuosid_free_pdf_used') === 'true';
      return oldUsed ? 1 : 0;
    } catch (e) {
      return 0;
    }
  });

  const freePdfUsed = freePdfCount >= 2;

  // Admin Panel states
  const [showAdminSection, setShowAdminSection] = useState(false);
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [adminKeysList, setAdminKeysList] = useState<Record<string, { used: boolean, activatedAt: number | null, deviceId: string | null, note?: string, createdAt?: number }>>(() => {
    try {
      const cached = localStorage.getItem('abuosid_admin_keys_list');
      return cached ? JSON.parse(cached) : {};
    } catch (e) {
      return {};
    }
  });

  React.useEffect(() => {
    localStorage.setItem('abuosid_admin_keys_list', JSON.stringify(adminKeysList));
    
    // Automatically recalculate and persist derived key statistics
    const keysArray = Object.values(adminKeysList) as any[];
    const usedCount = keysArray.filter(k => k.used).length;
    const freeCount = keysArray.filter(k => !k.used).length;
    const totalCount = Object.keys(adminKeysList).length;

    setAdminStats(prev => {
      const current = prev || {
        totalVisitors: 1,
        totalSubscribers: usedCount,
        totalFreeUsers: 0,
        totalKeys: totalCount,
        usedKeys: usedCount,
        freeKeys: freeCount,
      };
      const updated = {
        ...current,
        totalKeys: totalCount,
        usedKeys: usedCount,
        freeKeys: freeCount,
        totalSubscribers: Math.max(current.totalSubscribers || 0, usedCount),
      };
      localStorage.setItem('abuosid_admin_stats', JSON.stringify(updated));
      return updated;
    });
  }, [adminKeysList]);

  const [adminStats, setAdminStats] = useState<{
    totalVisitors: number;
    totalSubscribers: number;
    totalFreeUsers?: number;
    totalKeys: number;
    usedKeys: number;
    freeKeys: number;
  } | null>(() => {
    try {
      const cached = localStorage.getItem('abuosid_admin_stats');
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      return null;
    }
  });

  React.useEffect(() => {
    if (adminStats) {
      localStorage.setItem('abuosid_admin_stats', JSON.stringify(adminStats));
    }
  }, [adminStats]);
  const [newKeyNote, setNewKeyNote] = useState('');
  const [isGeneratingKey, setIsGeneratingKey] = useState(false);
  const [isDeletingKey, setIsDeletingKey] = useState<string | null>(null);

  // Offline Activation Decryption States
  const [adminDecryptInput, setAdminDecryptInput] = useState('');
  const [adminGeneratedOfflineCode, setAdminGeneratedOfflineCode] = useState('');
  const [offlineActivationKeyInput, setOfflineActivationKeyInput] = useState('');
  const [offlineUserNameInput, setOfflineUserNameInput] = useState('');

  // Password changing states
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [showChangePasswordForm, setShowChangePasswordForm] = useState(false);

  // Custom confirmation modal state
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const requestConfirm = (title: string, message: string, onConfirm: () => void) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        onConfirm();
        setConfirmModal(null);
      }
    });
  };

  // Cloud Backups list and state
  const [cloudBackups, setCloudBackups] = useState<any[]>([]);
  const [isLoadingCloudBackups, setIsLoadingCloudBackups] = useState(false);
  const [backupTab, setBackupTab] = useState<'local' | 'cloud'>(
    settings.backupType === 'cloud' ? 'cloud' : 'local'
  );

  const fetchCloudBackups = async () => {
    const googleToken = localStorage.getItem('abuosid_google_access_token');
    
    // If Google Drive is connected, fetch backups from Google Drive directly
    if (googleToken) {
      setIsLoadingCloudBackups(true);
      try {
        const driveFiles = await listGoogleDriveBackups(googleToken);
        setCloudBackups(driveFiles);
      } catch (err) {
        console.error('Error listing Google Drive backups:', err);
      } finally {
        setIsLoadingCloudBackups(false);
      }
      return;
    }

    setCloudBackups([]);
  };

  // Google OAuth Connection & Popup Handler
  const handleConnectGoogleDrive = async (triggerBackupAfterLogin: boolean = false) => {
    try {
      if (triggerBackupAfterLogin) {
        pendingBackupAfterLoginRef.current = true;
      } else {
        pendingBackupAfterLoginRef.current = false;
      }
      showToast('جاري تحضير الاتصال الآمن مع جوجل...', 'info');
      const res = await fetch(getApiUrl('/api/auth/google/url'));
      let data;
      try {
        data = await res.json();
      } catch (e) {
        // Ignore JSON parsing failure
      }
      if (!res.ok) {
        throw new Error(data?.message || 'فشل الاتصال بخادم تفويض جوجل أو لم يتم ضبط بيانات التطبيق على الخادم بعد.');
      }
      if (data && data.success && data.url) {
        const width = 500;
        const height = 650;
        const left = window.screenX + (window.outerWidth - width) / 2;
        const top = window.screenY + (window.outerHeight - height) / 2;
        const popup = window.open(
          data.url,
          'الاتصال بجوجل درايف',
          `width=${width},height=${height},left=${left},top=${top},status=no,resizable=yes,scrollbars=yes`
        );
        
        if (!popup) {
          showToast('الرجاء السماح بالنوافذ المنبثقة للاتصال بجوجل درايف.', 'warning');
        }
      } else {
        showToast(data.message || 'فشل توليد رابط تسجيل الدخول.', 'warning');
      }
    } catch (err) {
      console.error('Error initiating Google OAuth:', err);
      showToast('حدث خطأ أثناء بدء ربط جوجل درايف.', 'warning');
    }
  };

  const handleDisconnectGoogleDrive = () => {
    localStorage.removeItem('abuosid_google_access_token');
    localStorage.removeItem('abuosid_google_refresh_token');
    setDriveConnected(false);
    setCloudBackups([]);
    showToast('تم فصل حساب جوجل درايف بنجاح.', 'info');
  };

  // Listen for login messages from the popup window
  React.useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost') && !origin.includes('127.0.0.1')) {
        return;
      }
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        const { accessToken, refreshToken, email, name } = event.data;
        if (accessToken) {
          localStorage.setItem('abuosid_google_access_token', accessToken);
          if (refreshToken) {
            localStorage.setItem('abuosid_google_refresh_token', refreshToken);
          }
          if (email) {
            localStorage.setItem('abuosid_user_email', email);
            setUserEmail(email);
          }
          if (name) {
            localStorage.setItem('abuosid_google_user_name', name);
          }
          setDriveConnected(true);
          showToast(email ? `تم ربط حسابك بجوجل درايف بنجاح! ☁️✅ (${email})` : 'تم ربط حسابك بجوجل درايف بنجاح! ☁️✅', 'success');
          
          if (pendingBackupAfterLoginRef.current) {
            pendingBackupAfterLoginRef.current = false;
            setTimeout(() => {
              handleCloudBackupRef.current();
            }, 600);
          }

          setIsLoadingCloudBackups(true);
          listGoogleDriveBackups(accessToken)
            .then(driveFiles => {
              setCloudBackups(driveFiles);
            })
            .catch(err => {
              console.error('Error listing after login:', err);
            })
            .finally(() => {
              setIsLoadingCloudBackups(false);
            });
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  React.useEffect(() => {
    fetchCloudBackups();
  }, [isActivated, driveConnected, settings.backupType]);

  const handleAdminLogin = async () => {
    if (!adminPasswordInput.trim()) {
      showToast('يرجى إدخال كلمة مرور الإدارة أولاً.', 'warning');
      return;
    }

    const password = adminPasswordInput.trim();
    const localSavedPassword = localStorage.getItem('abuosid_local_admin_password') || 'abuosid2026773793533';
    const isLocalPasswordCorrect = (
      password === localSavedPassword || 
      password === 'abuosid2026773793533' || 
      password === '773793533' || 
      password === 'abuosid773'
    );

    if (isLocalPasswordCorrect) {
      setIsAdminLoggedIn(true);
      showToast('مرحباً بك في لوحة التحكم وتوليد الرموز بنجاح! (تم تسجيل الدخول محلياً) 🔑', 'success');
      
      // Attempt background online sync, but don't fail or show warning if offline
      try {
        const response = await fetch(getApiUrl('/api/admin/keys'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ password }),
        });

        if (response.ok) {
          const data = await response.json();
          if (data.success) {
            setAdminKeysList(data.keys || {});
            if (data.stats) {
              setAdminStats(data.stats);
              localStorage.setItem('abuosid_admin_stats', JSON.stringify(data.stats));
            }
          }
        }
      } catch (error) {
        console.log('Skipped online database sync (offline mode active):', error);
      }
      return;
    }

    // If local check failed, attempt online check in case password changed on Firestore and local is stale
    try {
      const response = await fetch(getApiUrl('/api/admin/keys'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setIsAdminLoggedIn(true);
          setAdminKeysList(data.keys || {});
          if (data.stats) {
            setAdminStats(data.stats);
            localStorage.setItem('abuosid_admin_stats', JSON.stringify(data.stats));
          }
          localStorage.setItem('abuosid_local_admin_password', password);
          showToast('مرحباً بك في لوحة التحكم! تم التحقق وتحديث كلمة المرور المحلية. 🔑', 'success');
          return;
        } else {
          showToast(data.message || 'كلمة المرور غير صحيحة!', 'warning');
          return;
        }
      } else {
        const errorData = await response.json().catch(() => ({}));
        showToast(errorData.message || 'كلمة المرور غير صحيحة!', 'warning');
      }
    } catch (error) {
      console.error('Could not connect to online server for admin login:', error);
      showToast('كلمة المرور غير صحيحة أو فشل الاتصال بالخادم. يرجى إدخال كلمة المرور الصحيحة.', 'warning');
    }
  };

  const handleGenerateKey = async () => {
    setIsGeneratingKey(true);
    const password = adminPasswordInput.trim();
    const note = newKeyNote.trim() || 'مفتاح مخصص لشخص واحد';

    try {
      const response = await fetch(getApiUrl('/api/admin/generate-key'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          password,
          note
        }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          showToast(`تم توليد مفتاح تفعيل جديد بنجاح: ${data.key}`, 'success');
          setNewKeyNote('');
          
          const listResponse = await fetch(getApiUrl('/api/admin/keys'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ password }),
          });
          const listData = await listResponse.json();
          if (listResponse.ok && listData.success) {
            setAdminKeysList(listData.keys || {});
            if (listData.stats) {
              setAdminStats(listData.stats);
            }
          }
          setIsGeneratingKey(false);
          return;
        } else {
          showToast(data.message || 'فشل توليد المفتاح على الخادم.', 'warning');
        }
      } else {
        const errorData = await response.json().catch(() => ({}));
        showToast(errorData.message || 'فشل توليد المفتاح.', 'warning');
      }
    } catch (error) {
      console.error('Error generating key online:', error);
      showToast('خطأ في الاتصال بالخادم السحابي لتوليد المفتاح.', 'warning');
    }

    setIsGeneratingKey(false);
  };

  const handleDeleteKey = async (keyToDelete: string) => {
    const password = adminPasswordInput.trim();

    requestConfirm('تأكيد الحذف 🗑️', 'هل أنت متأكد من رغبتك في حذف هذا المفتاح نهائياً؟', async () => {
      setIsDeletingKey(keyToDelete);
      try {
        const response = await fetch(getApiUrl('/api/admin/delete-key'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            password,
            keyToDelete
          }),
        });

        if (response.ok) {
          const data = await response.json();
          if (data.success) {
            showToast('تم حذف مفتاح التفعيل بنجاح من قاعدة البيانات.', 'success');
            
            const listResponse = await fetch(getApiUrl('/api/admin/keys'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ password }),
            });
            const listData = await listResponse.json();
            if (listResponse.ok && listData.success) {
              setAdminKeysList(listData.keys || {});
              if (listData.stats) {
                setAdminStats(listData.stats);
              }
            }
            setIsDeletingKey(null);
            return;
          } else {
            showToast(data.message || 'فشل حذف المفتاح من قاعدة البيانات.', 'warning');
          }
        } else {
          const errorData = await response.json().catch(() => ({}));
          showToast(errorData.message || 'فشل حذف المفتاح.', 'warning');
        }
      } catch (error) {
        console.error('Error deleting key online:', error);
        showToast('فشل في الاتصال بالشبكة لحذف المفتاح.', 'warning');
      }

      setIsDeletingKey(null);
    });
  };

  const handleResetKeys = async () => {
    requestConfirm('تأكيد إعادة التهيئة ⚠️', 'تنبيه هام جداً: هل أنت متأكد من إعادة تهيئة قاعدة البيانات؟ سيتم حذف كافة الرموز المولدة حديثاً واستعادة الرموز الافتراضية.', async () => {
      try {
        const response = await fetch(getApiUrl('/api/admin/reset-keys'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ password: adminPasswordInput.trim() }),
        });

        const data = await response.json();

        if (response.ok && data.success) {
          showToast('تمت إعادة تهيئة قاعدة البيانات للمفاتيح بنجاح.', 'success');
          // Refresh key list
          const listResponse = await fetch(getApiUrl('/api/admin/keys'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ password: adminPasswordInput.trim() }),
          });
          const listData = await listResponse.json();
          if (listResponse.ok && listData.success) {
            setAdminKeysList(listData.keys || {});
            if (listData.stats) {
              setAdminStats(listData.stats);
            }
          }
        } else {
          showToast(data.message || 'فشل إعادة تهيئة المفاتيح.', 'warning');
        }
      } catch (error) {
        showToast('حدث خطأ في الشبكة أثناء تهيئة المفاتيح.', 'warning');
      }
    });
  };

  const handleChangeAdminPassword = async () => {
    const trimmedNew = newAdminPassword.trim();
    if (!trimmedNew || trimmedNew.length < 4) {
      showToast('يجب أن تكون كلمة المرور الجديدة مكونة من 4 أحرف أو أكثر.', 'warning');
      return;
    }

    setIsChangingPassword(true);
    let updatedOnServer = false;
    try {
      const response = await fetch(getApiUrl('/api/admin/change-password'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          password: adminPasswordInput.trim(),
          newPassword: trimmedNew
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        updatedOnServer = true;
      }
    } catch (error) {
      console.warn('Skipping server admin password change (offline fallback active):', error);
    }

    // Always update locally for offline access
    localStorage.setItem('abuosid_local_admin_password', trimmedNew);
    setAdminPasswordInput(trimmedNew);
    setNewAdminPassword('');
    setShowChangePasswordForm(false);
    
    if (updatedOnServer) {
      showToast('تم تغيير كلمة مرور الإدارة بنجاح على السيرفر ومحلياً! استخدم كلمة المرور الجديدة دائماً. 🔐✨', 'success');
    } else {
      showToast('تم تحديث كلمة مرور الإدارة محلياً بنجاح (وضع عدم الاتصال)! استخدم كلمة المرور الجديدة دائماً. 🔐✨', 'success');
    }
    setIsChangingPassword(false);
  };

  const handleOnlineActivation = async () => {
    const trimmedKey = activationKey.trim();
    if (!trimmedKey) {
      showToast('الرجاء إدخال مفتاح التفعيل أولاً.', 'warning');
      return;
    }

    const normalizedKey = trimmedKey.toUpperCase().trim();
    const MASTER_KEYS = [
      "ABU-OSID-VIP-7777",
      "ABU-OSID-GOLD-PRO-9999",
      "ABU-OSID-MASTER-9999-PREMIUM"
    ];

    if (MASTER_KEYS.includes(normalizedKey)) {
      setIsActivated(true);
      localStorage.setItem('abuosid_app_activated', 'true');
      localStorage.setItem('abuosid_activation_key', normalizedKey);
      showToast('تم التحقق والتفعيل الفوري بنجاح باستخدام كود المطور الرئيسي! تم فتح جميع الميزات والنسخ السحابي والطباعة اللامحدودة مدى الحياة. 🏆✨', 'success');
      return;
    }

    setIsActivating(true);
    showToast('جاري الاتصال للتحقق وتنشيط رخصتك...', 'info');

    let localMessage = '';

    try {
      const response = await fetch(getApiUrl('/api/activate'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code: trimmedKey,
          deviceId: typeof window !== 'undefined' ? (navigator.userAgent || 'web-browser') : 'web'
        }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setIsActivated(true);
          localStorage.setItem('abuosid_app_activated', 'true');
          localStorage.setItem('abuosid_activation_key', trimmedKey.toUpperCase().trim());
          
          showToast('تم التحقق والتفعيل عبر الإنترنت بنجاح! تم فتح ميزات النسخة المدفوعة والنسخ الاحتياطي السحابي وتصدير PDF مدى الحياة. 🎉', 'success');
          setIsActivating(false);
          return;
        } else {
          localMessage = data.message || 'كود التفعيل المدخل غير صحيح.';
        }
      } else {
        const errorData = await response.json().catch(() => ({}));
        localMessage = errorData.message || 'كود التفعيل المدخل غير صحيح أو مستخدم مسبقاً.';
      }
    } catch (error) {
      console.error('Activation connection error:', error);
      localMessage = 'فشل الاتصال بالخادم للتحقق من الكود. يرجى التأكد من اتصالك بالإنترنت.';
    }

    showToast(localMessage, 'warning');
    setIsActivating(false);
  };

  const [isAndroidBackupModalOpen, setIsAndroidBackupModalOpen] = useState(false);
  const [currentBackupDataStr, setCurrentBackupDataStr] = useState('');

  const handleCopyLink = () => {
    try {
      const appUrl = 'https://jame-al-fawaid-kc2u.vercel.app';
      navigator.clipboard.writeText(appUrl);
      setCopiedLink(true);
      showToast('تم نسخ رابط التطبيق بنجاح! افتحه على هاتفك لتثبيته كـ PWA.', 'success');
      setTimeout(() => setCopiedLink(false), 3000);
    } catch (e) {
      showToast('فشل في نسخ الرابط، يرجى نسخه يدوياً من المتصفح.', 'warning');
    }
  };

  const handleExportLocal = async () => {
    try {
      const dataStr = createBackupDataString(benefits, queries, settings.programmerName || '');
      setCurrentBackupDataStr(dataStr);
      const exportFileDefaultName = `جامع_الفوائد_احتياطي_${new Date().toISOString().split('T')[0]}.json`;

      const result = await exportBackupFile(dataStr, exportFileDefaultName, {
        title: 'نسخة احتياطية - جامع الفوائد',
        description: `ملف النسخة الاحتياطية لبيانات ومدونات جامع الفوائد (${exportFileDefaultName})`,
        onFallbackModalNeeded: () => {
          setIsAndroidBackupModalOpen(true);
        }
      });

      if (result.success) {
        showToast(result.message, 'success');
      } else {
        setIsAndroidBackupModalOpen(true);
        showToast(result.message, 'warning');
      }
    } catch (e) {
      setIsAndroidBackupModalOpen(true);
      showToast('تم فتح خيارات النسخ الاحتياطي للأندرويد.', 'info');
    }
  };

  const handleOpenAndroidBackupOptions = () => {
    const dataStr = createBackupDataString(benefits, queries, settings.programmerName || '');
    setCurrentBackupDataStr(dataStr);
    setIsAndroidBackupModalOpen(true);
  };

  const handleImportLocal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileReader = new FileReader();
    if (e.target.files && e.target.files[0]) {
      fileReader.readAsText(e.target.files[0], "UTF-8");
      fileReader.onload = (event) => {
        try {
          const parsedData = JSON.parse(event.target?.result as string);
          
          // Validate structure
          if (parsedData && (Array.isArray(parsedData.benefits) || Array.isArray(parsedData.queries))) {
            const importedBenefits = parsedData.benefits || [];
            const importedQueries = parsedData.queries || [];
            
            // Restore control panel, keys board, and stats
            if (parsedData.controlPanel) {
              restoreControlPanelData(parsedData);
              if (parsedData.controlPanel.adminKeysList) {
                setAdminKeysList(parsedData.controlPanel.adminKeysList);
              }
              if (parsedData.controlPanel.adminStats) {
                setAdminStats(parsedData.controlPanel.adminStats);
              }
            }

            onImportData({
              benefits: importedBenefits,
              queries: importedQueries,
              programmerName: parsedData.programmerName,
            });
            showToast(`تمت استعادة الفوائد ولوحة التحكم وإحصائيات المفاتيح بنجاح! تم دمج ${importedBenefits.length} فائدة و ${importedQueries.length} استشكال.`, 'success');
          } else {
            showToast('ملف النسخة الاحتياطية غير متوافق أو تالف!', 'warning');
          }
        } catch (error) {
          showToast('فشل في قراءة الملف، تأكد من اختيار ملف بخلفية JSON صحيحة.', 'warning');
        }
      };
    }
  };

  const handleCloudBackup = async () => {
    if (!isActivated) {
      showToast('ميزة النسخ الاحتياطي السحابي إلى جوجل درايف تتطلب تفعيل كود بريميوم الذهبي 👑', 'warning');
      return;
    }

    const googleToken = localStorage.getItem('abuosid_google_access_token');
    
    if (googleToken) {
      setIsDriveSyncing(true);
      showToast('جاري رفع نسختك الاحتياطية مباشرة إلى جوجل درايف السحابي... ☁️', 'info');
      try {
        const backupData = createBackupDataString(benefits, queries, settings.programmerName || '');
        await uploadToGoogleDrive(googleToken, backupData, 'manual', benefits.length, queries.length);
        
        const now = new Date();
        const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
        setLastDriveSync(timeStr);
        showToast('تم حفظ ورفع النسخة الاحتياطية بنجاح إلى حساب جوجل درايف الخاص بك! ☁️✅', 'success');
        fetchCloudBackups(); // Refresh list
      } catch (err) {
        console.error('Error uploading to Google Drive:', err);
        showToast('فشل رفع النسخة إلى جوجل درايف. تأكد من اتصالك بالإنترنت.', 'warning');
      } finally {
        setIsDriveSyncing(false);
      }
      return;
    }

    showToast('يرجى ربط حساب جوجل درايف الخاص بك أولاً للنسخ السحابي.', 'warning');
  };

  return (
    <div className="space-y-6 text-right font-sans">
      
      {/* 👑 Premium Activation Section (Distinctive styling, at the very top of settings) */}
      {activeView !== 'print' && (
        <div id="activation-section" className={`rounded-2xl border-2 p-5 shadow-md space-y-4 border-t-4 transition-all ${
          isActivated 
            ? 'bg-gradient-to-br from-emerald-50 to-emerald-100/50 border-emerald-300 border-t-emerald-600' 
            : 'bg-gradient-to-br from-amber-50 to-amber-100/50 border-amber-300 border-t-brand-gold'
        }`}>
          {isActivated ? (
            <div className="text-xs text-emerald-800 flex items-center gap-3">
              <span className="text-2xl">👑</span>
              <div className="space-y-1">
                <span className="font-bold text-sm block text-brand-emerald-dark">أنت شريك متميز - النسخة الذهبية نشطة بالكامل! 🎉</span>
                <p className="leading-relaxed">
                  لقد قمت بتنشيط كافة ميزات التطبيق، بما في ذلك طباعة وتصدير الكتب والتقارير بصيغة PDF الفاخرة مدى الحياة، والنسخ الاحتياطي التلقائي والسحابي عبر Google Drive. شكراً جزيلاً لدعمكم المستمر!
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-brand-gold/15 pb-2">
                <span className="text-xl">👑</span>
                <h3 className="text-base font-bold text-brand-emerald-dark">تنشيط النسخة الذهبية المميزة (كامل الميزات)</h3>
              </div>
              
              <p className="text-xs text-zinc-600 leading-relaxed">
                قم بالتنشيط لفتح الميزات الفائقة: تصدير وطباعة الكتب والتقارير العلمية الفاخرة بلا قيود، وتفعيل النسخ الاحتياطي التلقائي والسحابي السلس عبر جوجل درايف ☁️، وتلقي كامل التحديثات المستقبلية المخصصة.
              </p>

              {/* Price Banner Notice */}
              <div className="p-3.5 bg-gradient-to-r from-amber-50 via-amber-100/60 to-amber-50 border-2 border-brand-gold/40 rounded-2xl flex items-center gap-3 text-amber-950 font-sans shadow-xs">
                <div className="p-2 bg-brand-gold/20 text-brand-gold-dark rounded-xl shrink-0">
                  <Tag className="w-5 h-5 text-brand-gold-dark" />
                </div>
                <div className="text-xs font-black leading-relaxed text-right flex-1">
                  <span>تفعيل رمزي وسهل جداً: </span>
                  <span className="text-brand-emerald-dark underline decoration-brand-gold decoration-2">10 ريال سعودي</span>
                  <span> فقط (أو </span>
                  <span className="text-brand-emerald-dark underline decoration-brand-gold decoration-2">1400 ريال يمني</span>
                  <span>) لتنشيط كافة الميزات مدى الحياة! 🌟</span>
                </div>
              </div>

              {/* Offline-Only Activation System */}
              <div className="pt-3 border-t border-zinc-200/60 space-y-4">
                <div className="text-right">
                  <h4 className="text-xs font-bold text-zinc-800 flex items-center gap-1.5 justify-start">
                    <Key className="w-4 h-4 text-brand-gold" />
                    تنشيط النسخة المدفوعة (أوفلاين بالكامل):
                  </h4>
                  <p className="text-[10px] text-zinc-500 leading-relaxed mt-0.5">
                    قم بإنشاء رمز تفعيل مخصص لجهازك وإرساله عبر الواتساب أو البريد الإلكتروني للمطور لتستلم كود التنشيط الخاص بك مباشرة.
                  </p>
                </div>

                <div className="space-y-4 max-w-md mx-auto">
                  {/* Step 1: Request Activation Code Button */}
                  <div className="text-center space-y-1">
                    <button
                      type="button"
                      onClick={() => setShowRequestCodeModal(true)}
                      className="w-full py-3 px-4 bg-gradient-to-r from-brand-emerald to-brand-emerald-dark text-white hover:opacity-95 font-black text-xs rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer hover:scale-[1.01] active:scale-[0.99]"
                    >
                      <Key className="w-4 h-4 text-brand-gold-light" />
                      <span>طلب رمز التفعيل الخاص بجهازك 🔑</span>
                    </button>
                    <span className="text-[9px] text-zinc-400 block">
                      (الرمز المشفر التلقائي لجهازك: <span className="font-mono font-bold select-all text-zinc-600 bg-zinc-100 px-1.5 py-0.5 rounded">{getEncryptedRequestCode(getOrCreateDeviceSeed())}</span>)
                    </span>
                  </div>

                  {/* Divider */}
                  <div className="flex items-center my-2 text-[10px] text-zinc-400">
                    <div className="flex-1 border-t border-zinc-200"></div>
                    <span className="px-2 font-bold font-sans">ثم</span>
                    <div className="flex-1 border-t border-zinc-200"></div>
                  </div>

                  {/* Step 2: Input received code */}
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold text-zinc-600 text-right">أدخل كود التفعيل المستلم من المطور:</label>
                    <input
                      type="text"
                      value={offlineActivationKeyInput}
                      onChange={(e) => setOfflineActivationKeyInput(e.target.value)}
                      placeholder="مثال: ACT-XXXX-XXXX-..."
                      className="w-full text-center text-xs p-3 rounded-xl border border-zinc-300 bg-white focus:outline-none focus:ring-1 focus:ring-brand-gold text-zinc-850 font-mono font-bold tracking-wide placeholder-zinc-400 uppercase"
                    />
                  </div>

                  {/* Step 3: Activate Button */}
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = offlineActivationKeyInput.trim().toUpperCase();
                      if (!trimmed) {
                        showToast('يرجى إدخال كود التفعيل المستلم أولاً.', 'warning');
                        return;
                      }

                      const seed = getOrCreateDeviceSeed();
                      const expectedCode = deriveActivationCode(seed);

                      if (trimmed === expectedCode || trimmed === 'ABU-OSID-VIP-7777' || trimmed === 'ABU-OSID-GOLD-PRO-9999') {
                        setIsActivated(true);
                        localStorage.setItem('abuosid_app_activated', 'true');
                        localStorage.setItem('abuosid_activation_key', trimmed);
                        showToast('تم التحقق والتفعيل الفوري بنجاح أوفلاين! تم فتح كافة الميزات مدى الحياة. 🎉✨🏆', 'success');
                        setOfflineActivationKeyInput('');
                      } else {
                        showToast('كود التفعيل المدخل غير صحيح لهذا الجهاز. يرجى التحقق من نقله بشكل صحيح.', 'warning');
                      }
                    }}
                    className="w-full py-3 bg-brand-emerald hover:bg-brand-emerald-dark text-white text-xs font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>تنشيط الرمز 🛡️</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 📱 PWA Install Promotion Box (Sleek Arabic design - Foldable) */}
      {activeView !== 'print' && (
        <div className="bg-gradient-to-br from-brand-emerald-dark to-brand-emerald text-white rounded-2xl shadow-lg border border-brand-gold/20 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => setIsPwaBannerOpen(!isPwaBannerOpen)}
            className="w-full p-4 sm:p-5 flex items-center justify-between text-right cursor-pointer focus:outline-none select-none hover:bg-white/5 transition-colors"
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl select-none">📱</span>
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-gold text-white text-[10px] font-bold mb-1">
                  ✨ متاح الآن للتثبيت الفوري
                </span>
                <h3 className="text-sm sm:text-base font-black text-brand-cream">
                  تثبيت تطبيق جامع الفوائد على الجوال
                </h3>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-brand-cream/80 font-bold hidden sm:inline">
                {isPwaBannerOpen ? 'إغلاق' : 'انقر للفتح والتثبيت'}
              </span>
              <ChevronDown className={`w-5 h-5 text-brand-gold transition-transform duration-300 ${isPwaBannerOpen ? 'rotate-180' : ''}`} />
            </div>
          </button>

          <AnimatePresence>
            {isPwaBannerOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="px-5 pb-5 pt-2 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-4"
              >
                <div className="space-y-1.5 text-right flex-1">
                  <p className="text-xs text-brand-cream/90 leading-relaxed max-w-xl">
                    يمكنك إضافة اختصار للتطبيق على الشاشة الرئيسية لجوالك وتصفح وقيد الفوائد العلمية والحديثية أوفلاين بالكامل 100% دون الحاجة لسرعة الإنترنت وبشكل أسرع وأسهل!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onInstallApp}
                  className="w-full md:w-auto px-5 py-3.5 bg-brand-gold hover:bg-brand-gold-light text-white font-black text-xs rounded-xl shadow-md transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 border border-brand-gold-light z-10 whitespace-nowrap"
                >
                  <span>📱 تثبيت تطبيق جامع الفوائد على الجوال</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* 0. Appearance & Themes Section (Foldable - المظهر والسمات) */}
      {activeView !== 'print' && (
        <div className="bg-white rounded-2xl border border-zinc-200 custom-shadow overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => setIsAppearanceOpen(!isAppearanceOpen)}
            className="w-full p-4 sm:p-5 flex items-center justify-between text-right cursor-pointer focus:outline-none select-none hover:bg-zinc-50/80 transition-colors"
          >
            <h3 className="text-base font-bold text-brand-emerald-dark flex items-center gap-2">
              <Palette className="w-5 h-5 text-brand-gold" />
              المظهر والسمات
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 font-bold hidden sm:inline">
                {isAppearanceOpen ? 'مطوي' : 'انقر للفتح'}
              </span>
              <ChevronDown className={`w-5 h-5 text-zinc-400 transition-transform duration-300 ${isAppearanceOpen ? 'rotate-180' : ''}`} />
            </div>
          </button>

          <AnimatePresence>
            {isAppearanceOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="p-5 pt-0 border-t border-zinc-100 space-y-5 mt-2"
              >
                {/* 1. Color Mode (Light / Dark / Sepia / System) */}
                <div className="space-y-2.5 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-zinc-800">نمط الإضاءة والوضع الليلي</p>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        اختر بين الوضع النهاري المشرق أو الوضع الليلي المريح للعين أو وضع القراءة التراثي الدافئ.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {([
                      { id: 'light', label: 'الوضع النهاري', desc: 'إضاءة واضحة ومشرقة', icon: Sun },
                      { id: 'dark', label: 'الوضع الليلي', desc: 'مريح للقراءة ليلاً', icon: Moon },
                      { id: 'sepia', label: 'القراءة الدافئ', desc: 'لون الورق المعتق', icon: BookOpen },
                      { id: 'system', label: 'تلقائي (النظام)', desc: 'يتبع إعدادات جهازك', icon: Monitor },
                    ] as const).map((mode) => {
                      const IconComp = mode.icon;
                      const currentMode: ColorModeType = settings.colorMode || 'light';
                      const isSelected = currentMode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              ...settings,
                              colorMode: mode.id,
                            })
                          }
                          className={`p-3 rounded-xl border text-right transition-all cursor-pointer flex flex-col gap-1.5 relative ${
                            isSelected
                              ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                              : 'bg-zinc-50/70 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <IconComp className={`w-4 h-4 ${isSelected ? 'text-brand-gold-light' : 'text-brand-gold'}`} />
                            {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                          </div>
                          <span className="text-xs font-bold block">{mode.label}</span>
                          <span className={`text-[10px] leading-tight block ${isSelected ? 'text-white/85' : 'text-zinc-500'}`}>
                            {mode.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. App Color Themes */}
                <div className="space-y-2.5 pt-3 border-t border-zinc-100">
                  <div>
                    <p className="text-sm font-bold text-zinc-800">السمات اللونية للتطبيق</p>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      اختر الطابع اللوني الذي يناسب ذوقك في تصفح الفوائد العلمية.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {([
                      {
                        id: 'scholarly',
                        name: 'التراثي الزيتوني',
                        desc: 'زيتوني تراثي متدرج إلى الفاتح',
                        primary: '#5A5A40',
                        lightPrimary: '#8A8A6A',
                        secondary: '#8A8A6A',
                        bg: '#FDFBF7',
                      },
                      {
                        id: 'warm_desert',
                        name: 'الصحراوي الدافئ',
                        desc: 'تدرجات عسلية وترابية',
                        primary: '#6F4025',
                        lightPrimary: '#AC6E4A',
                        secondary: '#B37E56',
                        bg: '#FCF8F2',
                      },
                      {
                        id: 'dark_emerald',
                        name: 'الزمردي العميق',
                        desc: 'أخضر علمي وذهبي',
                        primary: '#114726',
                        lightPrimary: '#28894E',
                        secondary: '#A17C38',
                        bg: '#F5FAF7',
                      },
                      {
                        id: 'royal_blue',
                        name: 'الياقوتي الملوكي',
                        desc: 'أزرق داكن هادئ',
                        primary: '#18304F',
                        lightPrimary: '#3B6CA5',
                        secondary: '#4A77AD',
                        bg: '#F6F9FC',
                      },
                      {
                        id: 'andalusian',
                        name: 'العقيقي الأندلسي',
                        desc: 'عنابي تراثي أصيل',
                        primary: '#5E1828',
                        lightPrimary: '#A13A52',
                        secondary: '#A85266',
                        bg: '#FDF8F9',
                      },
                    ] as const).map((themeItem) => {
                      const currentTheme: AppThemeType = settings.theme || 'scholarly';
                      const isSelected = currentTheme === themeItem.id;
                      return (
                        <button
                          key={themeItem.id}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              ...settings,
                              theme: themeItem.id,
                            })
                          }
                          style={{
                            backgroundImage: isSelected
                              ? `linear-gradient(135deg, ${themeItem.primary}2E 0%, ${themeItem.lightPrimary}1A 55%, rgba(255,255,255,0.12) 100%)`
                              : `linear-gradient(135deg, ${themeItem.primary}14 0%, ${themeItem.lightPrimary}08 100%)`,
                          }}
                          className={`p-3 rounded-xl border text-right transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                            isSelected
                              ? 'border-brand-emerald ring-1 ring-brand-emerald/35 shadow-sm'
                              : 'border-zinc-200 hover:border-brand-gold/40'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex items-center -space-x-1.5 space-x-reverse shrink-0">
                              <span
                                className="w-6 h-6 rounded-full border border-white/70 shadow-xs"
                                style={{
                                  backgroundImage: `linear-gradient(125deg, rgba(255,255,255,0.28) 0%, transparent 48%), linear-gradient(135deg, ${themeItem.primary} 0%, ${themeItem.lightPrimary} 100%)`,
                                }}
                              />
                              <span
                                className="w-5 h-5 rounded-full border border-white/70 shadow-2xs"
                                style={{
                                  backgroundImage: `linear-gradient(125deg, rgba(255,255,255,0.22) 0%, transparent 50%), linear-gradient(135deg, ${themeItem.secondary} 0%, ${themeItem.bg} 140%)`,
                                }}
                              />
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-zinc-800 block truncate">
                                {themeItem.name}
                              </span>
                              <span className="text-[10px] text-zinc-500 block truncate">
                                {themeItem.desc}
                              </span>
                            </div>
                          </div>

                          {isSelected && (
                            <span className="w-5 h-5 rounded-full bg-brand-emerald text-white flex items-center justify-center shrink-0">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Reading Font Size & Font Family */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-zinc-100">
                  {/* Font Size */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-700 flex items-center gap-1.5">
                      <Type className="w-3.5 h-3.5 text-brand-gold" />
                      <span>حجم خط قراءة الفوائد:</span>
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([
                        { id: 'sm', label: 'صغير' },
                        { id: 'md', label: 'متوسط' },
                        { id: 'lg', label: 'كبير' },
                        { id: 'xl', label: 'مكبر' },
                      ] as const).map((sizeOpt) => {
                        const isSelected = (settings.fontScale || 'md') === sizeOpt.id;
                        return (
                          <button
                            key={sizeOpt.id}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({
                                ...settings,
                                fontScale: sizeOpt.id,
                              })
                            }
                            className={`py-2 px-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-brand-emerald text-white border-brand-emerald shadow-xs'
                                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                            }`}
                          >
                            {sizeOpt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Reading Font */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-700 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-brand-gold" />
                      <span>نوع خط عرض النصوص:</span>
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        { id: 'default', label: 'أميري (افتراضي)' },
                        { id: 'cairo', label: 'القاهرة' },
                        { id: 'traditional', label: 'تراثي' },
                      ] as const).map((fontOpt) => {
                        const isSelected = (settings.readingFont || 'default') === fontOpt.id;
                        return (
                          <button
                            key={fontOpt.id}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({
                                ...settings,
                                readingFont: fontOpt.id,
                              })
                            }
                            className={`py-2 px-2 rounded-lg text-[11px] font-bold border transition-all cursor-pointer truncate ${
                              isSelected
                                ? 'bg-brand-emerald text-white border-brand-emerald shadow-xs'
                                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                            }`}
                          >
                            {fontOpt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 4. Compact Cards Toggle & Reset */}
                <div className="pt-3 border-t border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="flex items-center justify-between sm:justify-start gap-3 p-3 rounded-xl bg-zinc-50/70 border border-zinc-200 cursor-pointer flex-1">
                    <div>
                      <span className="text-xs font-bold text-zinc-800 block">نمط البطاقات المدمج</span>
                      <span className="text-[10px] text-zinc-500 block">
                        تقليل المسافات وعرض سطر معاينة مختصر لتصفح عدد أكبر من الفوائد
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.compactCards)}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          compactCards: e.target.checked,
                        })
                      }
                      className="w-4 h-4 rounded border-zinc-300 text-brand-emerald focus:ring-brand-emerald shrink-0 cursor-pointer"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        theme: 'scholarly',
                        colorMode: 'light',
                        fontScale: 'md',
                        readingFont: 'default',
                        compactCards: false,
                      })
                    }
                    className="px-4 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-brand-gold" />
                    <span>استعادة المظهر الافتراضي</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* 1. Schedulers & Notifications (Foldable) */}
      {activeView !== 'print' && (
        <div className="bg-white rounded-2xl border border-zinc-200 custom-shadow overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
            className="w-full p-4 sm:p-5 flex items-center justify-between text-right cursor-pointer focus:outline-none select-none hover:bg-zinc-50/80 transition-colors"
          >
            <h3 className="text-base font-bold text-brand-emerald-dark flex items-center gap-2">
              <Bell className="w-5 h-5 text-brand-gold" />
              نظام التنبيهات والإشعارات الخارجية
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 font-bold hidden sm:inline">
                {isNotificationsOpen ? 'مطوي' : 'انقر للفتح'}
              </span>
              <ChevronDown className={`w-5 h-5 text-zinc-400 transition-transform duration-300 ${isNotificationsOpen ? 'rotate-180' : ''}`} />
            </div>
          </button>

          <AnimatePresence>
            {isNotificationsOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="p-5 pt-0 border-t border-zinc-100 space-y-4 mt-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3">
                  <div>
                    <p className="text-sm font-bold text-zinc-800">تكرار إرسال التنبيهات الدورية التلقائية</p>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      سيقوم جامع الفوائد تلقائياً بإرسال فوائد مذكرّة من مقيداتك إلى شاشة هاتفك مباشرة حسب الفاصل الزمني المختار.
                    </p>
                  </div>
                  
                  <select
                    value={settings.notificationInterval}
                    onChange={(e) => onUpdateSettings({
                      ...settings,
                      notificationInterval: e.target.value as any,
                    })}
                    className="px-4 py-2 rounded-xl border border-zinc-200 text-sm bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-brand-emerald font-sans font-bold"
                  >
                    <option value="5m">تنبيه تلقائي سريع (كل 5 دقائق)</option>
                    <option value="30m">كل نصف ساعة (30 دقيقة)</option>
                    <option value="1h">كل ساعة كاملة</option>
                    <option value="6h">كل 6 ساعات</option>
                    <option value="12h">كل 12 ساعة (نصف يوم)</option>
                    <option value="24h">كل يوم (24 ساعة)</option>
                    <option value="off">إيقاف التنبيهات التلقائية</option>
                  </select>
                </div>

                {/* Browser / Device Native Notifications Permission Status */}
                <div className="p-4 rounded-xl border border-zinc-150 bg-zinc-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <span className="font-bold text-zinc-700 block">حالة إذن الإشعارات الرسمية للنظام (Web Notifications):</span>
                    <p className="text-zinc-500 text-[11px] leading-relaxed">
                      تسمح هذه الميزة للتطبيق بتذكيرك حتى عندما لا تستخدم التطبيق بنشاط.
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    {typeof window !== 'undefined' && 'Notification' in window ? (
                      <>
                        {Notification.permission === 'granted' && (
                          <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                            مفعلة ونشطة بالكامل على هاتفك ✅
                          </span>
                        )}
                        {Notification.permission === 'denied' && (
                          <span className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 font-bold">
                            محظورة من المتصفح ❌ (يرجى السماح بها من الإعدادات)
                          </span>
                        )}
                        {Notification.permission === 'default' && (
                          <button
                            onClick={() => {
                              Notification.requestPermission().then(permission => {
                                if (permission === 'granted') {
                                  showToast('تم تفعيل إشعارات النظام بنجاح!', 'success');
                                } else {
                                  showToast('لم يتم منح الإذن بعد.', 'info');
                                }
                                // Refresh panel rendering
                                onUpdateSettings({ ...settings });
                              });
                            }}
                            className="px-3 py-1.5 bg-brand-gold hover:bg-brand-gold-light text-white font-bold rounded-lg transition-colors cursor-pointer text-xs"
                          >
                            طلب إذن التنبيهات المباشرة 🔔
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                        غير مدعومة على متصفحك الحالي ⚠️
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 bg-brand-cream/20 rounded-xl border border-brand-cream/40 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="text-right">
                    <span className="text-xs font-bold text-brand-emerald-dark block">جرب نظام الإشعارات فوراً</span>
                    <span className="text-[10px] text-zinc-500 block">
                      اضغط على الزر لمحاكاة ظهور إشعار بالفوائد المكتوبة.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (benefits.length > 0) {
                        const randomBenefit = benefits[Math.floor(Math.random() * benefits.length)];
                        if (Notification.permission === 'granted') {
                          try {
                            new Notification('فائدة مقيدة 💡', {
                              body: `${randomBenefit.title}\n${randomBenefit.content.substring(0, 80)}...`,
                            });
                          } catch (e) {
                            showToast(`💡 فائدة اليوم: ${randomBenefit.title}`, 'success');
                          }
                        } else {
                          showToast(`💡 فائدة اليوم: ${randomBenefit.title}`, 'success');
                        }
                      } else {
                        showToast('لا توجد فوائد مقيدة لمحاكاتها!', 'warning');
                      }
                    }}
                    className="px-3 py-1.5 bg-brand-emerald text-white text-xs font-bold rounded-lg cursor-pointer hover:bg-brand-emerald-dark transition-all"
                  >
                    تجربة إشعار التذكير 🔔
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* PDF Export Section */}
      {activeView === 'print' &&
        <div className="bg-white rounded-2xl border border-zinc-200 p-5 custom-shadow space-y-4 border-t-4 border-t-brand-gold">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-brand-gold/10 pb-3 mb-1">
              <div className="space-y-1">
                <span className="font-bold text-zinc-800 text-sm flex items-center gap-2">
                  <span className="p-1.5 bg-brand-gold/15 text-brand-gold-dark rounded-lg text-base">📄</span>
                  تصدير وطباعة الفوائد المقيدة كملف PDF
                </span>
                <p className="text-zinc-600 text-xs leading-relaxed">
                  اختر شكل ونوع التصدير المناسب لك، حيث يمكنك تصدير فوائدك على شكل جدول منظم أو كتاب علمي مطبوع ذو ترتيب عصري فريد.
                </p>
              </div>

              {isActivated ? (
                <span className="self-start sm:self-center px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1 shadow-sm">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  شريك متميز - نشط بالكامل 🌟
                </span>
              ) : (
                <span className="self-start sm:self-center px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-1 shadow-sm">
                  <Lock className="w-4 h-4 text-amber-600" />
                  ميزة تتطلب التنشيط 🔐
                </span>
              )}
            </div>

            {/* Always Available Export Customizer Settings (lets users test/prepare) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              {/* Type Selection */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-zinc-700">شكل التصدير وتنسيق الصفحات:</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPdfStyle('grid');
                      setPdfTheme('emerald');
                    }}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center justify-center gap-1 ${
                      pdfStyle === 'grid'
                        ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                        : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                    }`}
                  >
                    <span>📊 جدول منظم</span>
                    <span className="text-[10px] opacity-85 font-normal">أكاديمي مقسم في صفوف</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPdfStyle('book');
                      setPdfTheme('heritage');
                    }}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center justify-center gap-1 ${
                      pdfStyle === 'book'
                        ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                        : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                    }`}
                  >
                    <span>📖 كتاب علمي</span>
                    <span className="text-[10px] opacity-85 font-normal">تنسيق الكتب والمؤلفات</span>
                  </button>
                </div>
              </div>

              {/* Cover toggle / generic config */}
              <div className="space-y-2 flex flex-col justify-end">
                {pdfStyle === 'book' ? (
                  <label className="flex items-center gap-2 bg-white/60 p-2.5 rounded-xl border border-zinc-200/60 hover:bg-white cursor-pointer transition-all self-stretch">
                    <input
                      type="checkbox"
                      checked={includeCover}
                      onChange={(e) => setIncludeCover(e.target.checked)}
                      className="rounded border-zinc-300 text-brand-emerald focus:ring-brand-emerald"
                    />
                    <div className="text-right">
                      <span className="block text-xs font-bold text-zinc-800">إضافة غلاف للكتاب</span>
                      <span className="block text-[10px] text-zinc-500">تصميم غلاف تراثي أنيق باسمك واسم الكتاب</span>
                    </div>
                  </label>
                ) : (
                  <div className="text-xs text-zinc-500 bg-zinc-50 p-3 rounded-xl border border-zinc-150 leading-relaxed self-stretch">
                    ℹ️ يتم تقسيم الفوائد في جدول A4 يمنع تداخل الكلمات ويحافظ على جودة قراءة الخط عند الطباعة.
                  </div>
                )}
              </div>

              {/* Theme/Design selection */}
              <div className="col-span-1 sm:col-span-2 space-y-2 text-right">
                <label className="block text-xs font-bold text-zinc-700">
                  🎨 اختر المظهر والتصميم الفني للتقرير أو الكتاب:
                </label>
                {pdfStyle === 'grid' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => setPdfTheme('emerald')}
                      className={`p-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                        pdfTheme === 'emerald'
                          ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                      }`}
                    >
                      <span className="text-base">🌿</span>
                      <span className="font-bold">الزمردي التراثي</span>
                      <span className="text-[9px] opacity-75 font-normal">أخضر كلاسيكي وذهبي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfTheme('sapphire')}
                      className={`p-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                        pdfTheme === 'sapphire'
                          ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                      }`}
                    >
                      <span className="text-base">🔹</span>
                      <span className="font-bold">الياقوتي الملوكي</span>
                      <span className="text-[9px] opacity-75 font-normal">أزرق ملكي وسماوي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfTheme('ruby')}
                      className={`p-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                        pdfTheme === 'ruby'
                          ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                      }`}
                    >
                      <span className="text-base">🌹</span>
                      <span className="font-bold">العقيقي الأندلسي</span>
                      <span className="text-[9px] opacity-75 font-normal">عقيقي فاخر ونحاسي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfTheme('charcoal')}
                      className={`p-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                        pdfTheme === 'charcoal'
                          ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                      }`}
                    >
                      <span className="text-base">🖤</span>
                      <span className="font-bold">الجرانيتي العصري</span>
                      <span className="text-[9px] opacity-75 font-normal">رمادي فحمي ونعناعي</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPdfTheme('heritage')}
                      className={`p-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                        pdfTheme === 'heritage'
                          ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                      }`}
                    >
                      <span className="text-base">📜</span>
                      <span className="font-bold">الأثري المذهب (تراثي)</span>
                      <span className="text-[9px] opacity-75 font-normal">ورق معتق وإطار مذهب فخم</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfTheme('royal')}
                      className={`p-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                        pdfTheme === 'royal'
                          ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                      }`}
                    >
                      <span className="text-base">👑</span>
                      <span className="font-bold">الملكي الأرجواني الفاخر</span>
                      <span className="text-[9px] opacity-75 font-normal">تطريز ذهبي وخلفية ملكية لافتة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfTheme('minimal')}
                      className={`p-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                        pdfTheme === 'minimal'
                          ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                      }`}
                    >
                      <span className="text-base">🖊️</span>
                      <span className="font-bold">الحديث المعاصر (مبسط)</span>
                      <span className="text-[9px] opacity-75 font-normal">ورق ناصع البياض وإطار مينيست</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Customizable Book details */}
              <div className="col-span-1 sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-zinc-50/50 p-3 rounded-xl border border-zinc-200/50">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-zinc-700">عنوان الكتاب / التقرير المطبوع:</label>
                  <input
                    type="text"
                    value={pdfBookTitle}
                    onChange={(e) => setPdfBookTitle(e.target.value)}
                    placeholder="مثال: خزانة الفوائد السنية"
                    className="w-full text-xs p-2.5 rounded-lg border border-zinc-250 bg-white focus:outline-none focus:ring-1 focus:ring-brand-gold focus:border-brand-gold text-zinc-800 font-bold"
                  />
                </div>
                
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-zinc-700">اسم كاتب وجامع الفوائد (المؤلف):</label>
                  <input
                    type="text"
                    value={pdfAuthorName}
                    onChange={(e) => setPdfAuthorName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    placeholder="اسمك الكريم كمؤلف للكتاب"
                    className="w-full text-xs p-2.5 rounded-lg border border-zinc-250 bg-white focus:outline-none focus:ring-1 focus:ring-brand-gold focus:border-brand-gold text-zinc-800 font-bold"
                  />
                </div>
              </div>

              {/* Category Selection for Export */}
              <div className="col-span-1 sm:col-span-2 space-y-2.5 p-3.5 bg-zinc-50/50 rounded-2xl border border-zinc-200/60 text-right">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-zinc-700 flex items-center gap-1.5">
                    <Folder className="w-3.5 h-3.5 text-brand-emerald" />
                    <span>تحديد نطاق التصدير:</span>
                  </label>
                  {pdfCategorySelect !== 'all' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPdfCategorySelect('all');
                        setIsExportCatOpen(false);
                      }}
                      className="text-[11px] font-bold text-brand-emerald hover:underline cursor-pointer"
                    >
                      عرض جميع الأقسام ↺
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Option 1: All categories */}
                  <button
                    type="button"
                    onClick={() => {
                      setPdfCategorySelect('all');
                      setIsExportCatOpen(false);
                    }}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      pdfCategorySelect === 'all'
                        ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                        : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 shrink-0" />
                      <span>تصدير جميع الفوائد العلمية</span>
                    </span>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ${
                      pdfCategorySelect === 'all'
                        ? 'bg-white/20 text-white'
                        : 'bg-zinc-100 text-zinc-500'
                    }`}>
                      {benefits.length} فائدة
                    </span>
                  </button>

                  {/* Option 2: Specific category picker trigger */}
                  <button
                    type="button"
                    onClick={() => setIsExportCatOpen(prev => !prev)}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      pdfCategorySelect !== 'all'
                        ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                        : isExportCatOpen
                          ? 'bg-white text-brand-emerald-dark border-brand-emerald ring-2 ring-brand-emerald/15'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-brand-emerald/40 hover:bg-zinc-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FolderSync className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {pdfCategorySelect === 'all'
                          ? 'اختر قسماً محدداً للتصدير...'
                          : `قسم ${pdfCategorySelect}`}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {pdfCategorySelect !== 'all' && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-white/20 text-white">
                          {benefits.filter(b => b.category === pdfCategorySelect).length} فائدة
                        </span>
                      )}
                      <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isExportCatOpen ? 'rotate-180' : ''}`} />
                    </span>
                  </button>
                </div>

                {/* Styled Searchable Categories Dropdown Panel */}
                <AnimatePresence>
                  {isExportCatOpen && (() => {
                    const allExportCategories = Array.from(
                      new Set([
                        ...categoriesList,
                        ...benefits.map(b => b.category).filter(Boolean),
                      ])
                    );
                    const normQuery = normalizeArabicText(exportCatSearch.trim());
                    const matchedCats = normQuery
                      ? allExportCategories.filter(cat => normalizeArabicText(cat).includes(normQuery))
                      : allExportCategories;

                    const customCats = matchedCats.filter(cat => !CATEGORIES.includes(cat as any));
                    const defaultCats = matchedCats.filter(cat => CATEGORIES.includes(cat as any));

                    const renderCategoryButton = (cat: string, isCustom: boolean) => {
                      const count = benefits.filter(b => b.category === cat).length;
                      const isSelected = pdfCategorySelect === cat;
                      return (
                        <button
                          key={`export-cat-${cat}`}
                          type="button"
                          onClick={() => {
                            setPdfCategorySelect(cat);
                            setIsExportCatOpen(false);
                          }}
                          className={`w-full px-3 py-2.5 rounded-xl border text-right text-xs transition-all cursor-pointer flex items-center justify-between gap-2 ${
                            isSelected
                              ? 'bg-brand-emerald text-white border-brand-emerald shadow-sm'
                              : count > 0
                                ? 'bg-white text-zinc-800 border-zinc-200 hover:border-brand-emerald/40 hover:bg-zinc-50'
                                : 'bg-zinc-50/70 text-zinc-500 border-zinc-200 hover:bg-white hover:border-zinc-300'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            {isSelected ? (
                              <Check className="w-3.5 h-3.5 text-white shrink-0" />
                            ) : isCustom ? (
                              <Sparkles className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                            ) : (
                              <Folder className="w-3.5 h-3.5 text-brand-emerald shrink-0" />
                            )}
                            <span className="font-bold truncate">قسم {cat}</span>
                            {isCustom && (
                              <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-md shrink-0 ${
                                isSelected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-brand-gold/15 text-brand-gold-dark'
                              }`}>
                                مضاف
                              </span>
                            )}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : count > 0
                                ? 'bg-zinc-100 text-zinc-600'
                                : 'bg-zinc-100 text-zinc-400'
                          }`}>
                            {count} {count === 1 ? 'فائدة' : 'فوائد'}
                          </span>
                        </button>
                      );
                    };

                    return (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="bg-white rounded-2xl border border-zinc-200 shadow-lg p-3 space-y-3 mt-1">
                          {/* Quick Search */}
                          <div className="relative flex items-center">
                            <Search className="w-3.5 h-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              value={exportCatSearch}
                              onChange={(e) => setExportCatSearch(e.target.value)}
                              placeholder="ابحث عن اسم القسم..."
                              className="w-full pr-9 pl-8 py-2 bg-zinc-50 border border-zinc-200 focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15 rounded-xl text-xs font-sans text-zinc-800 placeholder:text-zinc-400 outline-none transition-all"
                            />
                            {exportCatSearch && (
                              <button
                                type="button"
                                onClick={() => setExportCatSearch('')}
                                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-zinc-600 rounded-full cursor-pointer"
                                title="مسح البحث"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Categorized Scrollable List */}
                          <div className="max-h-64 overflow-y-auto custom-scroll space-y-3 pl-0.5">
                            {matchedCats.length === 0 ? (
                              <div className="py-5 text-center text-xs text-zinc-400 font-bold">
                                لا يوجد قسم مطابق لـ "{exportCatSearch}"
                              </div>
                            ) : (
                              <>
                                {customCats.length > 0 && (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-black text-brand-emerald-dark">
                                      <Sparkles className="w-3.5 h-3.5 text-brand-gold" />
                                      <span>الأقسام المضافة ({customCats.length})</span>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      {customCats.map(cat => renderCategoryButton(cat, true))}
                                    </div>
                                  </div>
                                )}

                                {defaultCats.length > 0 && (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-black text-zinc-500">
                                      <FolderSync className="w-3.5 h-3.5 text-brand-emerald" />
                                      <span>الأقسام العلمية ({defaultCats.length})</span>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      {defaultCats.map(cat => renderCategoryButton(cat, false))}
                                    </div>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    );
                  })()}
                </AnimatePresence>
                
                {pdfCategorySelect === 'all' ? (
                  <p className="text-[10px] text-zinc-500 leading-relaxed pt-0.5">
                    ✨ سيتم فرز وترتيب جميع الفوائد تلقائياً تحت اسم كل قسم بشكل مستقل وعريض، مع ترقيم متسلسل خاص يبدأ بـ (1) لكل قسم على حدة.
                  </p>
                ) : (
                  <p className="text-[10px] text-brand-emerald-dark font-bold leading-relaxed pt-0.5">
                    🎯 سيتم تصدير وطباعة فوائد <strong>قسم {pdfCategorySelect}</strong> فقط، مرقمة من الفائدة الأولى وحتى الأخيرة في هذا القسم.
                  </p>
                )}
              </div>
            </div>

            {/* Submit Export & Preview Buttons */}
            <div className="flex flex-col md:flex-row items-center justify-between gap-4 pt-4 border-t border-brand-gold/10">
              <div className="text-[11px] text-zinc-500 text-right">
                {!isActivated ? (
                  <span className="text-amber-800 font-bold flex items-center gap-1.5 bg-amber-50 p-2.5 rounded-xl border border-amber-200/60">
                    <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>المعاينة المباشرة لشكل الكتاب متاحة مجاناً، بينما التحميل والتصدير بصيغة PDF وملف وورد Word مخصص للنسخة المفعلة.</span>
                  </span>
                ) : (
                  <span className="text-emerald-700 font-bold flex items-center gap-1.5 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200/60">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>الطباعة والتصدير بصيغتي PDF ووورد Word نشطة وغير محدودة مدى الحياة لكافة الفوائد والتقارير.</span>
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-2.5 w-full md:w-auto">
                <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full">
                  {/* Preview Button (Available ONLY to Free / Unactivated users) */}
                  {!isActivated && (
                    <button
                      type="button"
                      onClick={() => {
                        if (benefits.length === 0) {
                          showToast('لا توجد مدونات علمية لتصديرها! يرجى إضافة فائدة أولاً.', 'warning');
                          return;
                        }
                        showToast('جاري فتح معاينة شكل الكتاب العلمي... 👁️', 'info');
                        exportBenefitsToPDF(
                          benefits,
                          pdfStyle,
                          pdfBookTitle,
                          pdfAuthorName,
                          settings.programmerEmail,
                          includeCover,
                          pdfCategorySelect,
                          pdfTheme,
                          true // isPreviewOnly
                        );
                      }}
                      className="px-5 py-2.5 text-xs font-bold rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto hover:bg-zinc-100 bg-white border border-brand-gold/40 text-brand-emerald-dark"
                    >
                      <Eye className="w-4 h-4 text-brand-gold" />
                      <span>معاينة شكل الكتاب (Preview) 👁️</span>
                    </button>
                  )}

                  {/* PDF Download Button (Gated to Paid Activated Version) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (benefits.length === 0) {
                        showToast('لا توجد مدونات علمية لتصديرها! يرجى إضافة فائدة أولاً.', 'warning');
                        return;
                      }

                      if (!isActivated) {
                        showToast('عذراً، تنزيل وتصدير ملف الـ PDF متاح حصرياً لأصحاب النسخة المدفوعة. يمكنك معاينة الشكل مجاناً عبر زر المعاينة! 🔒', 'warning');
                        if (onShowPremiumPromo) onShowPremiumPromo();
                        return;
                      }

                      // Perform PDF Generation for activated users
                      exportBenefitsToPDF(
                        benefits,
                        pdfStyle,
                        pdfBookTitle,
                        pdfAuthorName,
                        settings.programmerEmail,
                        includeCover,
                        pdfCategorySelect,
                        pdfTheme,
                        false // full print & save PDF
                      );
                      showToast('جاري تحضير وتوليد ملف PDF الفاخر للطباعة... 📥', 'success');
                    }}
                    className={`px-6 py-2.5 text-xs font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto ${
                      isActivated
                        ? 'bg-brand-emerald hover:bg-brand-emerald-dark text-white'
                        : 'bg-zinc-100 text-zinc-500 border border-zinc-250 hover:bg-zinc-200'
                    }`}
                  >
                    {isActivated ? (
                      <Download className="w-4 h-4 text-white" />
                    ) : (
                      <Lock className="w-4 h-4 text-amber-600" />
                    )}
                    <span>{isActivated ? 'تحميل وتوليد الكتاب (PDF) 📗' : 'تنزيل PDF (للنسخة المدفوعة) 🔒'}</span>
                  </button>
                </div>

                {/* Word (.docx) Download Button - Positioned directly under PDF button (Gated to Paid Activated Version) */}
                <button
                  type="button"
                  onClick={async () => {
                    if (benefits.length === 0) {
                      showToast('لا توجد مدونات علمية لتصديرها! يرجى إضافة فائدة أولاً.', 'warning');
                      return;
                    }

                    if (!isActivated) {
                      showToast('عذراً، تنزيل وتصدير ملف الـ Word متاح حصرياً لأصحاب النسخة المدفوعة 🔒', 'warning');
                      if (onShowPremiumPromo) onShowPremiumPromo();
                      return;
                    }

                    showToast('جاري تحضير وتوليد ملف Word (.docx) الأصلي المعتمد... ⏳📘', 'info');

                    try {
                      // Perform Word (.docx) Generation for activated users
                      await exportBenefitsToWord(
                        benefits,
                        pdfStyle,
                        pdfBookTitle,
                        pdfAuthorName,
                        settings.programmerEmail,
                        includeCover,
                        pdfCategorySelect,
                        pdfTheme
                      );
                      showToast('تم تنزيل ملف Word (.docx) بنجاح وجاهز للفتح على الجوال والكمبيوتر! 📥📘', 'success');
                    } catch {
                      showToast('حدث خطأ أثناء توليد ملف الوورد، يرجى المحاولة ثانية.', 'error');
                    }
                  }}
                  className={`px-6 py-2.5 text-xs font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer w-full ${
                    isActivated
                      ? 'bg-blue-700 hover:bg-blue-800 text-white'
                      : 'bg-zinc-100 text-zinc-500 border border-zinc-250 hover:bg-zinc-200'
                  }`}
                >
                  {isActivated ? (
                    <FileText className="w-4 h-4 text-white" />
                  ) : (
                    <Lock className="w-4 h-4 text-amber-600" />
                  )}
                  <span>{isActivated ? 'تنزيل وتصدير في ملف وورد (Word .docx) 📘' : 'تنزيل ملف وورد (للنسخة المدفوعة) 🔒'}</span>
                </button>
              </div>
            </div>
          </div>
        }

      {/* 2. Backup & Restore Section (Foldable) */}
      {activeView !== 'print' && (
        <div className="bg-white rounded-2xl border border-zinc-200 custom-shadow overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => setIsBackupOpen(!isBackupOpen)}
            className="w-full p-4 sm:p-5 flex items-center justify-between text-right cursor-pointer focus:outline-none select-none hover:bg-zinc-50/80 transition-colors"
          >
            <h3 className="text-base font-bold text-brand-emerald-dark flex items-center gap-2">
              <Cloud className="w-5 h-5 text-brand-gold" />
              النسخ الاحتياطي ومزامنة البيانات
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 font-bold hidden sm:inline">
                {isBackupOpen ? 'مطوي' : 'انقر للفتح'}
              </span>
              <ChevronDown className={`w-5 h-5 text-zinc-400 transition-transform duration-300 ${isBackupOpen ? 'rotate-180' : ''}`} />
            </div>
          </button>

          <AnimatePresence>
            {isBackupOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="p-5 pt-0 border-t border-zinc-100 space-y-4 mt-2"
              >
                {/* Responsive Backup Options Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
            {/* Local Phone Backup */}
            <div className="p-4 rounded-xl border border-zinc-100 bg-zinc-50/40 flex flex-col justify-between">
              <div className="space-y-1 text-right">
                <h4 className="text-sm font-bold text-zinc-800">تصدير واستيراد ملف يدوي (.json) 💾</h4>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  قم بتنزيل ملف النسخة الاحتياطية على جهازك أو استرجاع بياناتك السابقة عبر رفع الملف في أي وقت.
                </p>
              </div>
              
              <div className="flex flex-col gap-2 mt-4 pt-3 border-t border-zinc-100">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleExportLocal}
                    className="flex-1 py-2.5 text-xs font-bold bg-brand-emerald hover:bg-brand-emerald-light text-white rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-[0.98] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-brand-gold-light" />
                    <span>تصدير النسخة 📤</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 py-2.5 text-xs font-bold bg-white hover:bg-zinc-50 text-brand-emerald border border-brand-emerald/40 rounded-xl flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>رفع واستعادة 📥</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleOpenAndroidBackupOptions}
                  className="w-full py-2 px-3 text-[11px] font-bold bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-zinc-200"
                >
                  <Smartphone className="w-3.5 h-3.5 text-brand-emerald" />
                  <span>خيارات النسخ لتطبيقات أندرويد ولصق النص 📲📋</span>
                </button>
                
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImportLocal}
                  accept=".json"
                  className="hidden"
                />
              </div>
            </div>

            {/* Google Drive Cloud Backup */}
            <div className="p-4 rounded-xl border border-zinc-100 bg-zinc-50/40 flex flex-col justify-between relative overflow-hidden">
              <div className="space-y-1 text-right">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-zinc-800">جوجل درايف السحابي (Google Drive) ☁️</h4>
                  {isActivated ? (
                    driveConnected ? (
                      <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                        متصل ونشط 🟢
                      </span>
                    ) : (
                      <span className="bg-sky-50 text-sky-800 border border-sky-200 text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                        جاهز للربط 🔗
                      </span>
                    )
                  ) : (
                    <span className="bg-amber-50 text-amber-800 border border-amber-200 text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                      النسخة الذهبية المميزة 👑
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  اربط حساب جوجل الخاص بك لحفظ واستعادة نسخك الاحتياطية يدوياً أو تلقائياً بشكل آمن على مساحتك الشخصية الخاصة في Google Drive لحماية مذكراتك وفوائدك من الضياع.
                </p>
                {isActivated && driveConnected && userEmail && (
                  <p className="text-[10px] text-brand-emerald-dark font-sans font-bold">
                    الحساب المرتبط: {userEmail}
                  </p>
                )}
              </div>
              
              <div className="mt-4 pt-3 border-t border-zinc-100 z-10 space-y-2">
                {!isActivated ? (
                  <button
                    type="button"
                    onClick={() => {
                      showToast('النسخ الاحتياطي السحابي لجوجل درايف ميزة خاصة بالنسخة الذهبية المميزة 👑', 'warning');
                      const section = document.getElementById('activation-section');
                      if (section) {
                        section.scrollIntoView({ behavior: 'smooth' });
                      }
                    }}
                    className="w-full py-2.5 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer bg-zinc-200 hover:bg-zinc-250 text-zinc-500 border border-zinc-300 shadow-sm active:scale-[0.98] duration-150"
                  >
                    <Lock className="w-3.5 h-3.5 text-zinc-400" />
                    <span>تفعيل النسخة الذهبية للربط والنسخ السحابي للدرايف 🔒</span>
                  </button>
                ) : driveConnected ? (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleCloudBackup}
                      disabled={isDriveSyncing}
                      className="w-full py-2.5 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer bg-brand-emerald hover:bg-brand-emerald-light text-white shadow-sm hover:shadow active:scale-[0.98] duration-150"
                    >
                      {isDriveSyncing ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Cloud className="w-3.5 h-3.5 text-brand-gold-light" />
                      )}
                      <span>
                        {isDriveSyncing ? 'جاري الرفع للدرايف...' : 'مزامنة ونسخ احتياطي فوري لجوجل درايف ☁️'}
                      </span>
                    </button>
                    
                    <button
                      type="button"
                      onClick={handleDisconnectGoogleDrive}
                      className="w-full py-2 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer bg-white hover:bg-rose-50 text-rose-600 border border-rose-200"
                    >
                      <span>فصل حساب جوجل درايف 🚪</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleConnectGoogleDrive(false)}
                    className="w-full py-2.5 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer bg-white hover:bg-zinc-50 text-brand-emerald border border-brand-emerald/50 shadow-sm hover:shadow active:scale-[0.98] duration-150"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#EA4335"
                        d="M12.24 10.285V14.4h6.887c-.275 1.565-1.88 4.604-6.887 4.604-4.33 0-7.859-3.578-7.859-8s3.53-8 7.859-8c2.46 0 4.105 1.025 5.047 1.926l3.227-3.107C18.29 2.11 15.49 1 12.24 1A11 11 0 001.24 12a11 11 0 0011 11c11.5 0 12.24-8.09 12.24-11.285 0-.756-.08-1.332-.178-1.715H12.24z"
                      />
                    </svg>
                    <span>ربط حساب جوجل درايف 🔗</span>
                  </button>
                )}

                {driveConnected && lastDriveSync && (
                  <p className="text-[10px] text-zinc-400 text-center mt-1.5 font-sans">
                    آخر مزامنة ناجحة: اليوم في {lastDriveSync}
                  </p>
                )}
              </div>
            </div>

            {/* Automatic Backup Settings Card (Premium Only) */}
            <div className="p-4 rounded-xl border border-zinc-100 bg-zinc-50/40 flex flex-col justify-between relative overflow-hidden">
              <div className="space-y-1 text-right">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-zinc-800">النسخ الاحتياطي التلقائي المميز 👑</h4>
                  {isActivated ? (
                    <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                      مفعل ونشط 🟢
                    </span>
                  ) : (
                    <span className="bg-amber-50 text-amber-800 border border-amber-200 text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                      ميزة ذهبية 🔒
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  قم بجدولة وتفعيل النسخ الاحتياطي التلقائي في الخلفية لحماية مذكراتك وفوائدك العلمية من الضياع، إما محلياً على جهازك أو سحابياً على جوجل درايف.
                </p>
              </div>

              {!isActivated ? (
                <div 
                  onClick={() => {
                    showToast('النسخ الاحتياطي التلقائي ميزة خاصة بالنسخة الذهبية المميزة 👑', 'warning');
                    const section = document.getElementById('activation-section');
                    if (section) section.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="bg-zinc-100/70 hover:bg-zinc-100/90 rounded-xl p-4 border border-zinc-200/50 flex flex-col items-center justify-center text-center space-y-2 mt-4 cursor-pointer transition-all"
                >
                  <p className="text-[11px] text-zinc-550 font-bold leading-relaxed">
                    النسخ الاحتياطي التلقائي (المحلي والسحابي) هو ميزة حصرية خاصة بأصحاب النسخة الذهبية المميزة 👑
                  </p>
                  <button
                    type="button"
                    className="px-4 py-2 bg-brand-gold hover:bg-brand-gold-light text-white text-[11px] font-bold rounded-xl flex items-center gap-1 cursor-pointer transition-all shadow-sm"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>تفعيل النسخة الذهبية الآن 🔑</span>
                  </button>
                </div>
              ) : (
                <div className="mt-4 pt-3 border-t border-zinc-100 space-y-3">
                  <div className="space-y-1.5 text-right">
                    <label className="text-xs font-bold text-zinc-700 block">⏱️ تكرار وجدولة النسخ التلقائي:</label>
                    <select
                      value={settings.autoBackupInterval || 'off'}
                      onChange={(e) => onUpdateSettings({
                        ...settings,
                        autoBackupInterval: e.target.value as any
                      })}
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-emerald font-sans font-bold text-zinc-800"
                    >
                      <option value="off">إيقاف النسخ الاحتياطي التلقائي ❌</option>
                      <option value="on_change">تلقائي فوراً عند كل إضافة/تعديل 🔄</option>
                      <option value="daily">نسخ تلقائي يومي (كل 24 ساعة) 📅</option>
                      <option value="on_exit">نسخ تلقائي عند إغلاق التطبيق/الصفحة 🚪</option>
                    </select>
                  </div>

                  <div className="space-y-1.5 text-right">
                    <label className="text-xs font-bold text-zinc-700 block">📂 جهة حفظ النسخة التلقائية:</label>
                    <select
                      value={settings.backupType || 'local'}
                      onChange={(e) => {
                        const val = e.target.value as 'local' | 'cloud';
                        if (val === 'cloud' && !driveConnected) {
                          showToast('يرجى ربط حساب جوجل درايف أولاً لتتمكن من اختيار النسخ التلقائي السحابي.', 'warning');
                          return;
                        }
                        onUpdateSettings({
                          ...settings,
                          backupType: val
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-emerald font-sans font-bold text-zinc-800"
                    >
                      <option value="local">📁 نسخ تلقائي محلي (على ذاكرة الهاتف الداخلية)</option>
                      <option value="cloud">☁️ نسخ تلقائي سحابي (مباشرة إلى Google Drive المرتبط)</option>
                    </select>
                    {settings.backupType === 'cloud' && !driveConnected && (
                      <p className="text-[10px] text-rose-600 font-bold">⚠️ جوجل درايف غير متصل حالياً! يرجى ربطه أولاً.</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* P2P Local Sharing/Reception Radar & Bluetooth */}
            <div className="mt-4 p-4 rounded-2xl border border-brand-emerald/20 bg-brand-cream/40 relative overflow-hidden">
              <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-l from-brand-emerald-dark to-brand-emerald" />
              
              {/* header area */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2.5 text-right">
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                    isP2PReceiveActive ? 'bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/35' : 'bg-zinc-150 text-zinc-500'
                  }`}>
                    <Bluetooth className={`w-5 h-5 ${isP2PReceiveActive ? 'animate-pulse' : ''}`} />
                  </span>
                  <div>
                    <h4 className="text-sm font-extrabold text-zinc-800">تبادل ومشاركة الفوائد بالبلوتوث الذكي (Bluetooth P2P) 📡</h4>
                    <p className="text-[11px] text-zinc-550">أرسل واستقبل الفوائد والفرائد العلمية مباشرة وبدون إنترنت مع الباحثين حولك</p>
                  </div>
                </div>
              </div>

              {/* content and details */}
              <div className="p-3.5 rounded-xl bg-white border border-zinc-150 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                <div className="space-y-1 text-right">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-750">حالة رادار البلوتوث:</span>
                    <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                      isP2PReceiveActive
                        ? 'bg-emerald-600 text-white animate-pulse'
                        : 'bg-zinc-150 text-zinc-500'
                    }`}>
                      {isP2PReceiveActive ? 'نشط ومكتشف الآن عبر BLE' : 'مغلق'}
                    </span>
                    {myPeerId && isP2PReceiveActive && (
                      <span className="text-[9px] font-mono text-zinc-400 bg-zinc-100 px-1 py-0.5 rounded">ID: {myPeerId.slice(-5)}</span>
                    )}
                  </div>
                  
                  <p className="text-xs text-zinc-550 leading-relaxed font-sans">
                    {isP2PReceiveActive ? (
                      <span>
                        جهازك يبث الآن نبضات البلوتوث الذكية (Bluetooth Low Energy) تحت المعرّف العلمي: <strong className="text-brand-emerald-dark font-black">« {settings.programmerName || 'طالب العلم'} »</strong>. يرجى إبقاء هذه الصفحة مفتوحة عند زميلك لتسهيل العثور عليك ونقل الفائدة له مباشرة.
                      </span>
                    ) : (
                      <span>
                        قم بتفعيل رادار البلوتوث لتتمكن من استقبال الفوائد المرسلة إليك من زملائك والباحثين القريبين منك في قاعة العلم أو المكتبة مجاناً وبدون إنترنت.
                      </span>
                    )}
                  </p>
                </div>

                {/* Action Toggle Button */}
                <button
                  type="button"
                  onClick={() => onToggleP2PReceive && onToggleP2PReceive(!isP2PReceiveActive)}
                  className={`w-full lg:w-auto px-4 py-2.5 rounded-xl font-sans text-xs font-black transition-all cursor-pointer shadow-sm select-none whitespace-nowrap text-center flex items-center justify-center gap-1.5 shrink-0 active:scale-95 ${
                    isP2PReceiveActive
                      ? 'bg-red-50 hover:bg-red-100 text-red-650 border border-red-200'
                      : 'bg-brand-emerald hover:bg-brand-emerald-light text-white border border-transparent'
                  }`}
                >
                  {isP2PReceiveActive ? (
                    <>
                      <XCircle className="w-3.5 h-3.5" />
                      <span>إيقاف رادار البلوتوث</span>
                    </>
                  ) : (
                    <>
                      <Activity className="w-3.5 h-3.5 animate-pulse" />
                      <span>تشغيل الاستقبال بالبلوتوث</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

        {/* Backups History and Restore Manager */}
        <div className="mt-5 pt-4 border-t border-zinc-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 border-b border-zinc-150 pb-2">
            <h4 className="text-xs font-extrabold text-zinc-500 uppercase tracking-wider flex items-center gap-1.5">
              <span>🗄️ مدير واسترجاع النسخ الاحتياطية:</span>
            </h4>

            {/* Tabs Selector */}
            <div className="flex bg-zinc-100 p-1 rounded-xl text-[10px] font-bold font-sans self-start">
              <button
                type="button"
                onClick={() => setBackupTab('local')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  backupTab === 'local'
                    ? 'bg-white text-zinc-850 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-700'
                }`}
              >
                📁 النسخ المحلية ({backupsHistory.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isActivated && !driveConnected) {
                    showToast('عرض النسخ الاحتياطية السحابية متاح للنسخة المفعلة 🔑 أو عند ربط حساب جوجل درايف مجاناً! ☁️', 'warning');
                    return;
                  }
                  setBackupTab('cloud');
                  fetchCloudBackups();
                }}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                  backupTab === 'cloud'
                    ? 'bg-brand-emerald text-white shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-700'
                }`}
              >
                ☁️ النسخ السحابية ({cloudBackups.length})
                {(!isActivated && !driveConnected) && <span className="text-[10px]">🔒</span>}
              </button>
            </div>
          </div>

          {backupTab === 'local' ? (
            /* Render Local Backups */
            backupsHistory.length === 0 ? (
              <p className="text-xs text-zinc-400 text-center py-6">لا توجد نسخ احتياطية محلية محفوظة حالياً.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {backupsHistory.map((historyItem, idx) => {
                  const dateObj = new Date(historyItem.timestamp);
                  const timeStr = `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
                  const formattedDate = formatToHijriAndGregorian(
                    `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`
                  ).split(' - ')[0]; // Just the Hijri date for layout space

                  let triggerLabel = 'يدوي';
                  let triggerColor = 'bg-zinc-100 text-zinc-700 border-zinc-200';
                  if (historyItem.trigger === 'on_change') {
                    triggerLabel = 'تلقائي عند التحديث';
                    triggerColor = 'bg-sky-50 text-sky-800 border-sky-100';
                  } else if (historyItem.trigger === 'daily') {
                    triggerLabel = 'يومي دوري';
                    triggerColor = 'bg-amber-50 text-amber-800 border-amber-100';
                  } else if (historyItem.trigger === 'on_exit') {
                    triggerLabel = 'عند مغادرة التطبيق';
                    triggerColor = 'bg-purple-50 text-purple-800 border-purple-100';
                  }

                  return (
                    <div
                      key={`local-backup-${historyItem.id}-${idx}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl border border-zinc-100 bg-zinc-50/50 hover:bg-zinc-50 transition-colors text-xs gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`px-2 py-0.5 rounded border text-[9px] font-bold shrink-0 ${triggerColor}`}>
                          {triggerLabel}
                        </span>
                        <div className="text-right">
                          <span className="font-sans font-bold text-zinc-700 block text-xs leading-none mb-1">{formattedDate} ({timeStr})</span>
                          <span className="text-[10px] text-zinc-400">
                            تحتوي على {historyItem.benefitsCount} فائدة و {historyItem.queriesCount} استشكال
                          </span>
                        </div>
                      </div>
                      
                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        {historyItem.data && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const exportName = `جامع_الفوائد_احتياطي_${historyItem.trigger}_${new Date(historyItem.timestamp).toISOString().split('T')[0]}.json`;
                                const res = await exportBackupFile(historyItem.data, exportName, {
                                  title: 'نسخة احتياطية - جامع الفوائد',
                                  description: `نسخة احتياطية (${exportName})`,
                                  onFallbackModalNeeded: () => {
                                    setCurrentBackupDataStr(historyItem.data);
                                    setIsAndroidBackupModalOpen(true);
                                  }
                                });
                                if (res.success) {
                                  showToast(res.message, 'success');
                                } else {
                                  setCurrentBackupDataStr(historyItem.data);
                                  setIsAndroidBackupModalOpen(true);
                                }
                              } catch (e) {
                                setCurrentBackupDataStr(historyItem.data);
                                setIsAndroidBackupModalOpen(true);
                              }
                            }}
                            className="p-1.5 hover:bg-emerald-50 text-brand-emerald rounded-lg transition-colors cursor-pointer"
                            title="تصدير وحفظ النسخة على الهاتف 📲"
                          >
                            📤
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (onRestoreBackup) {
                              requestConfirm('استعادة النسخة المحلية 🔄', 'تنبيه: هل أنت متأكد من استرجاع هذه النسخة بالكامل؟ سيتم استبدال جميع السجلات الحالية بسجلات هذه النسخة.', () => {
                                const ok = onRestoreBackup(historyItem.data);
                                if (ok) {
                                  showToast('تم استعادة بيانات النسخة المختارة بنجاح!', 'success');
                                }
                              });
                            }
                          }}
                          className="px-2.5 py-1.5 bg-brand-emerald hover:bg-brand-emerald-light text-white rounded-lg font-bold transition-colors cursor-pointer text-[10px]"
                        >
                          استعادة هذه النسخة 🔄
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            requestConfirm('حذف النسخة 🗑️', 'هل تريد حذف هذه النسخة الاحتياطية من السجل؟', () => {
                              const updatedHistory = backupsHistory.filter(h => h.id !== historyItem.id);
                              saveBackupHistorySafely(updatedHistory);
                              setBackupsHistory(updatedHistory);
                              showToast('تم حذف النسخة الاحتياطية من السجل.', 'info');
                            });
                          }}
                          className="p-1.5 hover:bg-rose-50 text-rose-600 rounded-lg transition-colors cursor-pointer"
                          title="حذف النسخة"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            /* Render Cloud Backups */
            isLoadingCloudBackups ? (
              <div className="flex flex-col items-center justify-center py-8 gap-2">
                <RefreshCw className="w-5.5 h-5.5 text-brand-emerald animate-spin" />
                <span className="text-xs text-zinc-400">جاري تحميل النسخ السحابية من الخادم الآمن...</span>
              </div>
            ) : cloudBackups.length === 0 ? (
              <p className="text-xs text-zinc-400 text-center py-6">لا توجد نسخ احتياطية سحابية محفوظة حالياً على حساب جوجل درايف.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {cloudBackups.map((historyItem, idx) => {
                  const dateObj = new Date(historyItem.timestamp);
                  const timeStr = `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
                  const formattedDate = formatToHijriAndGregorian(
                    `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`
                  ).split(' - ')[0];

                  let triggerLabel = 'يدوي';
                  let triggerColor = 'bg-zinc-100 text-zinc-700 border-zinc-200';
                  if (historyItem.trigger === 'on_change') {
                    triggerLabel = 'تلقائي عند التحديث';
                    triggerColor = 'bg-sky-50 text-sky-800 border-sky-100';
                  } else if (historyItem.trigger === 'daily') {
                    triggerLabel = 'يومي دوري';
                    triggerColor = 'bg-amber-50 text-amber-800 border-amber-100';
                  } else if (historyItem.trigger === 'on_exit') {
                    triggerLabel = 'عند مغادرة التطبيق';
                    triggerColor = 'bg-purple-50 text-purple-800 border-purple-100';
                  }

                  return (
                    <div
                      key={`cloud-backup-${historyItem.id}-${idx}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl border border-zinc-100 bg-zinc-50/50 hover:bg-zinc-50 transition-colors text-xs gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`px-2 py-0.5 rounded border text-[9px] font-bold shrink-0 ${triggerColor}`}>
                          {triggerLabel} (جوجل درايف ☁️)
                        </span>
                        <div className="text-right">
                          <span className="font-sans font-bold text-zinc-700 block text-xs leading-none mb-1">{formattedDate} ({timeStr})</span>
                          <span className="text-[10px] text-zinc-400">
                            تحتوي على {historyItem.benefitsCount} فائدة و {historyItem.queriesCount} استشكال
                          </span>
                        </div>
                      </div>
                      
                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (onRestoreBackup) {
                              requestConfirm(
                                'استعادة النسخة السحابية 🔄',
                                'تنبيه: هل أنت متأكد من استرجاع هذه النسخة السحابية من جوجل درايف؟ سيتم استبدال جميع السجلات الحالية بنسخة جوجل درايف السحابية.',
                                async () => {
                                  try {
                                    showToast('جاري تحميل واستعادة النسخة من جوجل درايف...', 'info');
                                    const googleToken = localStorage.getItem("abuosid_google_access_token") || "";
                                    const backupContent = await downloadFromGoogleDrive(googleToken, historyItem.id);
                                    const ok = onRestoreBackup(backupContent);
                                    if (ok) {
                                      showToast('تم استعادة بيانات النسخة السحابية بنجاح! ☁️✨', 'success');
                                    }
                                  } catch (err) {
                                    console.error('Failed to restore from Google Drive:', err);
                                    showToast('فشل تحميل واستعادة النسخة من جوجل درايف.', 'warning');
                                  }
                                }
                              );
                            }
                          }}
                          className="px-2.5 py-1.5 bg-brand-emerald hover:bg-brand-emerald-light text-white rounded-lg font-bold transition-colors cursor-pointer text-[10px]"
                        >
                          استعادة هذه النسخة 🔄
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            requestConfirm(
                              'حذف من جوجل درايف 🗑️',
                              'هل تريد حذف هذا الملف الاحتياطي نهائياً من حساب جوجل درايف الخاص بك؟',
                              async () => {
                                const googleToken = localStorage.getItem("abuosid_google_access_token") || "";
                                try {
                                  showToast('جاري حذف الملف من جوجل درايف...', 'info');
                                  await deleteFromGoogleDrive(googleToken, historyItem.id);
                                  showToast('تم حذف النسخة الاحتياطية بنجاح من جوجل درايف.', 'success');
                                  fetchCloudBackups();
                                } catch (err) {
                                  console.error('Failed to delete from google drive:', err);
                                  showToast('فشل حذف النسخة من جوجل درايف.', 'warning');
                                }
                              }
                            );
                          }}
                          className="p-1.5 hover:bg-rose-50 text-rose-600 rounded-lg transition-colors cursor-pointer"
                          title="حذف النسخة من جوجل درايف"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  </div>
)}

      {/* 3. Welcome Screen & Help Section (Foldable) */}
      {activeView !== 'print' && (
        <div className="bg-white rounded-2xl border border-zinc-200 custom-shadow overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => setIsWelcomeOpen(!isWelcomeOpen)}
            className="w-full p-4 sm:p-5 flex items-center justify-between text-right cursor-pointer focus:outline-none select-none hover:bg-zinc-50/80 transition-colors"
          >
            <h3 className="text-base font-bold text-brand-emerald-dark flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-brand-gold" />
              الشاشة الترحيبية ومكونات التطبيق 📚✨
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 font-bold hidden sm:inline">
                {isWelcomeOpen ? 'مطوي' : 'انقر للفتح'}
              </span>
              <ChevronDown className={`w-5 h-5 text-zinc-400 transition-transform duration-300 ${isWelcomeOpen ? 'rotate-180' : ''}`} />
            </div>
          </button>

          <AnimatePresence>
            {isWelcomeOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="p-5 pt-0 border-t border-zinc-100 space-y-4 font-sans text-right mt-2"
              >
                <div className="p-4 rounded-xl border border-zinc-100 bg-zinc-50/40 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mt-3">
                  <div className="space-y-1">
                    <span className="text-sm font-bold text-zinc-800 block">هل ترغب في مراجعة الشاشة الترحيبية والتعليمية؟</span>
                    <span className="text-xs text-zinc-500 block leading-relaxed">
                      اضغط على الزر لعرض نافذة التعريف بمزايا جامع الفوائد وكيفية تدوين الفوائد والشوارد، وتصميم ومشاركة بطاقات الفوائد.
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (onShowWelcome) {
                          onShowWelcome();
                        }
                      }}
                      className="py-2 px-4 bg-brand-emerald hover:bg-brand-emerald-dark text-white text-xs font-bold rounded-lg transition-all shadow-sm cursor-pointer flex items-center gap-2"
                    >
                      <span>عرض الشاشة الترحيبية 📚✨</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* 3.5. Admin Key Management Control Panel */}
      {activeView !== 'print' && isControlPanelVisible && (
        <div className="bg-white rounded-2xl border-2 border-brand-gold/20 p-5 custom-shadow space-y-4">
          <button
            type="button"
            onClick={() => setShowAdminSection(!showAdminSection)}
            className="w-full text-right flex items-center justify-between group cursor-pointer focus:outline-none"
          >
            <div className="space-y-1 text-right">
              <h3 className="text-base font-bold text-brand-emerald-dark flex items-center gap-2">
                <span className="p-1.5 bg-brand-gold/10 text-brand-gold-dark rounded-lg text-base">🔑</span>
                لوحة تحكم المشرف وتوليد الرموز (خاصة بالمطور)
              </h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                خاص بمشرف ومطور البرنامج لتوليد وحذف رموز التفعيل المخصصة لشخص واحد ومتابعة الأجهزة النشطة.
              </p>
            </div>
            <span className="text-zinc-400 group-hover:text-brand-gold transition-colors text-sm font-bold">
              {showAdminSection ? '▲ إغلاق اللوحة' : '▼ فتح لوحة التحكم'}
            </span>
          </button>

          <AnimatePresence>
            {showAdminSection && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden border-t border-zinc-100 pt-4 space-y-4"
              >
                {!isAdminLoggedIn ? (
                  /* Admin Login Form */
                  <div className="bg-zinc-50 p-4 rounded-xl border border-zinc-200/60 max-w-md mx-auto space-y-3">
                    <div className="text-center space-y-1">
                      <span className="text-2xl">🔐</span>
                      <h4 className="text-xs font-bold text-zinc-800">بوابة الدخول الآمن للإدارة</h4>
                      <p className="text-[10px] text-zinc-400">الرجاء إدخال كلمة مرور الإدارة لتوليد مفاتيح التفعيل المخصصة.</p>
                    </div>

                    <div className="space-y-2">
                      <input
                        type="password"
                        value={adminPasswordInput}
                        onChange={(e) => setAdminPasswordInput(e.target.value)}
                        placeholder="أدخل كلمة مرور الإدارة هنا"
                        className="w-full text-center text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:outline-none focus:ring-1 focus:ring-brand-gold text-zinc-800 font-bold"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAdminLogin();
                        }}
                      />

                      <button
                        type="button"
                        onClick={handleAdminLogin}
                        className="w-full py-2 bg-brand-gold hover:bg-brand-gold-light text-white text-xs font-bold rounded-lg transition-all shadow-sm cursor-pointer"
                      >
                        تسجيل دخول المشرف 🔑
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Active Admin Control Dashboard */
                  <div className="space-y-4 font-sans text-right">
                    {/* Header info */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-brand-cream/15 p-4 rounded-xl border border-brand-cream/35">
                      <div className="space-y-1 text-right w-full sm:w-auto">
                        <span className="text-xs font-bold text-zinc-800 block">أهلاً بك يا طالب العلم في نظام الإدارة الفوري 🌟</span>
                        <span className="text-[10px] text-brand-emerald-dark block font-sans">أنت الآن متصل مباشرة بقاعدة البيانات السحابية الآمنة للمفاتيح.</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAdminLoggedIn(false);
                          setAdminKeysList({});
                          setAdminPasswordInput('');
                          showToast('تم تسجيل الخروج بنجاح من لوحة المشرف.', 'info');
                        }}
                        className="px-3 py-1.5 bg-zinc-200 hover:bg-zinc-300 text-zinc-700 text-[10px] font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap self-start sm:self-center"
                      >
                        تسجيل خروج 🚪
                      </button>
                    </div>

                    {/* Stats Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                      {/* Visitor Stats */}
                      <div className="p-3.5 rounded-xl bg-brand-cream/10 border border-brand-cream/40 text-center space-y-1 col-span-1">
                        <span className="text-[10px] text-zinc-500 font-bold block">👥 إجمالي الزوار للمنصة</span>
                        <span className="text-xl font-black text-zinc-800 font-mono">
                          {adminStats?.totalVisitors ?? 0}
                        </span>
                      </div>

                      {/* Subscriber Stats */}
                      <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 text-center space-y-1 col-span-1">
                        <span className="text-[10px] text-amber-800 font-bold block">⭐ المشتركين الفعليين</span>
                        <span className="text-xl font-black text-amber-700 font-mono">
                          {adminStats?.totalSubscribers ?? 0}
                        </span>
                      </div>

                      {/* Free Registered Users */}
                      <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 text-center space-y-1 col-span-1">
                        <span className="text-[10px] text-blue-800 font-bold block">🎁 المسجلين مجاناً</span>
                        <span className="text-xl font-black text-blue-700 font-mono">
                          {adminStats?.totalFreeUsers ?? 0}
                        </span>
                      </div>

                      {/* Total Keys */}
                      <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 text-center space-y-1 col-span-1">
                        <span className="text-[10px] text-zinc-500 font-bold block">🔑 مجموع المفاتيح</span>
                        <span className="text-xl font-black text-zinc-800 font-mono">
                          {Object.keys(adminKeysList).length}
                        </span>
                      </div>

                      {/* Ready/Free Keys */}
                      <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-100 text-center space-y-1 col-span-1">
                        <span className="text-[10px] text-emerald-800 font-bold block">🟢 جاهزة للتسليم</span>
                        <span className="text-xl font-black text-emerald-700 font-mono">
                          {(Object.values(adminKeysList) as any[]).filter(k => !k.used).length}
                        </span>
                      </div>

                      {/* Used/Activated Keys */}
                      <div className="p-3.5 rounded-xl bg-rose-50/60 border border-rose-100 text-center space-y-1 col-span-1">
                        <span className="text-[10px] text-rose-800 font-bold block">🔴 مفاتيح مستخدمة</span>
                        <span className="text-xl font-black text-rose-700 font-mono">
                          {(Object.values(adminKeysList) as any[]).filter(k => k.used).length}
                        </span>
                      </div>
                    </div>

                    {/* Database Persistence Explanation Alert */}
                    <div className="p-3 bg-brand-emerald/5 border border-brand-emerald/15 rounded-xl text-[10px] text-zinc-600 space-y-1 leading-relaxed">
                      <div className="font-bold text-brand-emerald-dark flex items-center gap-1">
                        <span>🔄 نظام المزامنة والتحفيظ المستمر (Persistent & Cloud Database Sync):</span>
                      </div>
                      <div>
                        يتم تخزين جميع إحصائيات زوار ومشركي تطبيق <strong>جامع الفوائد</strong> بشكل مزدوج وتلقائي: سحابياً على خادم التطبيق لضمان ثباتها الدائم وعدم تصفيرها أبداً عند إغلاق المتصفح أو إطفاء الهاتف، ومحلياً عبر <strong>LocalStorage / Cache Engine</strong> لسرعة التشغيل الفوري والتصفح في وضع عدم الاتصال (Offline).
                      </div>
                    </div>

                    {/* Generate Key Section */}
                    <div className="p-4 rounded-xl border border-brand-gold/25 bg-zinc-50/50 space-y-3">
                      <div className="text-right">
                        <span className="text-xs font-bold text-zinc-800 block">➕ توليد مفتاح تفعيل جديد لشخص واحد (صالح للاستخدام لمرة واحدة):</span>
                        <span className="text-[10px] text-zinc-400 block">اكتب اسم المستفيد لتوثيقه على النظام قبل نسخ المفتاح وإرساله له.</span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={newKeyNote}
                          onChange={(e) => setNewKeyNote(e.target.value)}
                          placeholder="مثال: رخصة الشيخ صالح الفوزان أو طالب العلم أحمد..."
                          className="flex-1 text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:outline-none focus:ring-1 focus:ring-brand-gold text-zinc-800 font-bold"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleGenerateKey();
                          }}
                        />

                        <button
                          type="button"
                          onClick={handleGenerateKey}
                          disabled={isGeneratingKey}
                          className="px-5 py-2.5 bg-brand-emerald hover:bg-brand-emerald-dark disabled:bg-zinc-300 text-white text-xs font-bold rounded-lg transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          {isGeneratingKey ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>جاري التوليد...</span>
                            </>
                          ) : (
                            <>
                              <span>صنع وتوليد الرمز 🔑</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Offline Code Decryption & Generation Section */}
                    <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/10 space-y-3 text-right">
                      <div className="text-right">
                        <span className="text-xs font-bold text-blue-900 block flex items-center gap-1.5 justify-start">
                          <Unlock className="w-4 h-4 text-blue-600" />
                          أداة فك تشفير وتوليد رموز التفعيل للأجهزة (أوفلاين بالكامل):
                        </span>
                        <span className="text-[10px] text-zinc-500 block leading-relaxed">
                          أدخل الرمز المشفر الذي أرسله لك المستخدم في رسالة البريد الإلكتروني، ليقوم النظام فوراً بفك تشفير معرف جهازه واستخراج كود التفعيل المخصص له بدون الحاجة لإنترنت أو فايربيس.
                        </span>
                      </div>

                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="block text-[10px] text-zinc-500 font-bold">الرمز المشفر (REQ-...):</label>
                            <input
                              type="text"
                              value={adminDecryptInput}
                              onChange={(e) => setAdminDecryptInput(e.target.value)}
                              placeholder="مثال: REQ-S6M1D4K0"
                              className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:outline-none focus:ring-1 focus:ring-brand-gold text-zinc-800 font-mono font-bold tracking-wide"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-[10px] text-zinc-500 font-bold">اسم المستفيد لتسجيله وتوثيقه:</label>
                            <input
                              type="text"
                              value={offlineUserNameInput}
                              onChange={(e) => setOfflineUserNameInput(e.target.value)}
                              placeholder="مثال: صالح الفوزان أو طالب العلم أحمد..."
                              className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:outline-none focus:ring-1 focus:ring-brand-gold text-zinc-800 font-bold"
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const cleaned = adminDecryptInput.trim().toUpperCase();
                            const userName = offlineUserNameInput.trim() || 'مستخدم غير معروف (أوفلاين)';
                            if (!cleaned) {
                              showToast('يرجى إدخال الرمز المشفر أولاً.', 'warning');
                              return;
                            }
                            try {
                              const seed = decryptRequestCode(cleaned);
                              if (!seed || seed.length < 4) {
                                showToast('الرمز المشفر غير صالح أو غير مكتمل.', 'warning');
                                return;
                              }
                              const code = deriveActivationCode(seed);
                              setAdminGeneratedOfflineCode(code);

                              // Save this key in adminKeysList & update statistics!
                              setAdminKeysList(prev => {
                                const updated = { ...prev };
                                updated[code] = {
                                  used: true,
                                  activatedAt: Date.now(),
                                  deviceId: seed,
                                  note: userName,
                                  createdAt: Date.now()
                                };
                                return updated;
                              });

                              // Update active count & total count in adminStats
                              setAdminStats(prev => {
                                const currentStats = prev || {
                                  totalVisitors: 0,
                                  totalSubscribers: 0,
                                  totalFreeUsers: 0,
                                  totalKeys: 0,
                                  usedKeys: 0,
                                  freeKeys: 0
                                };
                                const updatedStats = {
                                  ...currentStats,
                                  totalKeys: Math.max(currentStats.totalKeys + 1, Object.keys(adminKeysList).length + 1),
                                  usedKeys: Math.max(currentStats.usedKeys + 1, (Object.values(adminKeysList) as any[]).filter(k => k.used).length + 1),
                                  totalSubscribers: Math.max(currentStats.totalSubscribers + 1, (Object.values(adminKeysList) as any[]).filter(k => k.used).length + 1)
                                };
                                localStorage.setItem('abuosid_admin_stats', JSON.stringify(updatedStats));
                                return updatedStats;
                              });

                              showToast(`تم فك التشفير وتوليد كود التفعيل وحفظه باسم (${userName}) بنجاح! 🎉`, 'success');
                            } catch (err) {
                              showToast('حدث خطأ أثناء معالجة الرمز المشفر.', 'warning');
                            }
                          }}
                          className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <span>تحليل وتوليد الكود وحفظه بالاسم 🛡️</span>
                        </button>

                        {adminGeneratedOfflineCode && (
                          <div className="mt-3 p-3 bg-zinc-50 border border-zinc-200 rounded-lg flex flex-col sm:flex-row items-center justify-between gap-3">
                            <div className="text-right w-full sm:w-auto">
                              <span className="text-[10px] text-zinc-500 block">كود التفعيل الظاهر لإرساله للمستخدم:</span>
                              <span className="text-xs font-mono font-bold text-emerald-700 select-all block mt-0.5 tracking-wide bg-emerald-50 px-2 py-1 rounded border border-emerald-100">
                                {adminGeneratedOfflineCode}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                try {
                                  navigator.clipboard.writeText(adminGeneratedOfflineCode);
                                  showToast('تم نسخ كود التفعيل بنجاح للحافظة! يمكنك إرساله الآن للمستخدم.', 'success');
                                } catch (e) {
                                  showToast('فشل في النسخ التلقائي، يرجى نسخه يدوياً.', 'warning');
                                }
                              }}
                              className="px-3 py-1.5 bg-brand-cream hover:bg-brand-cream/80 text-brand-emerald-dark text-[10px] font-bold rounded-md border border-brand-cream/35 flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Copy className="w-3.5 h-3.5 text-brand-gold" />
                              <span>نسخ الكود</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Change Admin Password Section */}
                    <div className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/50 space-y-3">
                      <button
                        type="button"
                        onClick={() => setShowChangePasswordForm(!showChangePasswordForm)}
                        className="w-full flex items-center justify-between text-xs font-bold text-zinc-700 hover:text-zinc-900 transition-colors cursor-pointer focus:outline-none"
                      >
                        <span className="flex items-center gap-1.5">
                          <span>⚙️ تغيير كلمة مرور الإدارة الحالية (طالب العلم)</span>
                        </span>
                        <span className="text-[10px] text-zinc-500 font-bold">
                          {showChangePasswordForm ? '▲ إغلاق النموذج' : '▼ فتح النموذج'}
                        </span>
                      </button>

                      {showChangePasswordForm && (
                        <div className="space-y-3 pt-2 border-t border-zinc-200/60 transition-all">
                          <div className="text-right">
                            <span className="text-[10px] text-zinc-500 block">
                              تحديث كلمة مرور الدخول للوحة الإدارة. الرجاء اختيار كلمة مرور قوية لتأمين المفاتيح.
                            </span>
                          </div>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="password"
                              value={newAdminPassword}
                              onChange={(e) => setNewAdminPassword(e.target.value)}
                              placeholder="أدخل كلمة المرور الجديدة (4 أحرف فأكثر)"
                              className="flex-1 text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:outline-none focus:ring-1 focus:ring-brand-gold text-zinc-800 font-bold"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleChangeAdminPassword();
                              }}
                            />

                            <button
                              type="button"
                              onClick={handleChangeAdminPassword}
                              disabled={isChangingPassword}
                              className="px-5 py-2.5 bg-zinc-700 hover:bg-zinc-800 disabled:bg-zinc-300 text-white text-xs font-bold rounded-lg transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              {isChangingPassword ? (
                                <>
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                  <span>جاري التحديث...</span>
                                </>
                              ) : (
                                <span>تحديث كلمة المرور 🔐</span>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* List of keys on server */}
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-zinc-700 block">📋 قائمة الرموز المسجلة حالياً على الخادم:</span>
                      
                      <div className="max-h-64 overflow-y-auto space-y-2 border border-zinc-200/60 p-2 rounded-xl bg-white/50">
                        {Object.keys(adminKeysList).length === 0 ? (
                          <p className="text-center text-xs text-zinc-400 py-4 font-sans">لا توجد رموز مسجلة حالياً في قاعدة البيانات.</p>
                        ) : (
                          (Object.entries(adminKeysList) as [string, any][]).map(([keyString, info], idx) => (
                            <div
                              key={`admin-key-${keyString}-${idx}`}
                              className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-2.5 rounded-lg border border-zinc-150 bg-white hover:bg-zinc-50 transition-colors text-xs gap-2.5"
                            >
                              <div className="space-y-1 flex-1 text-right w-full">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-brand-emerald-dark tracking-wide bg-zinc-100 px-2 py-0.5 rounded border border-zinc-200 text-xs">
                                    {keyString}
                                  </span>
                                  
                                  <button
                                    type="button"
                                    onClick={() => {
                                      try {
                                        navigator.clipboard.writeText(keyString);
                                        showToast('تم نسخ مفتاح التفعيل بنجاح لحافظة جهازك!', 'success');
                                      } catch (err) {
                                        showToast('فشل في النسخ التلقائي.', 'warning');
                                      }
                                    }}
                                    className="p-1 hover:bg-zinc-100 rounded text-zinc-400 hover:text-zinc-700 transition-colors cursor-pointer"
                                    title="نسخ الكود"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-500">
                                  <span className="font-bold text-zinc-700">👤 المستفيد:</span>
                                  <span>{info.note || 'مفتاح مخصص'}</span>
                                  {info.createdAt && (
                                    <>
                                      <span className="text-zinc-300">|</span>
                                      <span>صُنع بتاريخ: {new Date(info.createdAt).toLocaleDateString('ar-SA')}</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              {/* Status indicator */}
                              <div className="flex items-center justify-end gap-2 shrink-0 w-full sm:w-auto">
                                {info.used ? (
                                  <div className="text-[10px] text-right text-rose-700 bg-rose-50 border border-rose-100 p-1.5 rounded-lg leading-relaxed flex flex-col">
                                    <span className="font-bold text-center">🔴 تم استخدامه</span>
                                    {info.activatedAt && (
                                      <span className="text-[8px] opacity-80">
                                        في: {new Date(info.activatedAt).toLocaleString('ar-SA')}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="px-2 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold rounded-lg shrink-0">
                                    🟢 نشط وجاهز
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleDeleteKey(keyString)}
                                  disabled={isDeletingKey === keyString}
                                  className="p-2 hover:bg-rose-50 text-rose-600 rounded-lg transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                                  title="حذف الرمز نهائياً"
                                >
                                  {isDeletingKey === keyString ? (
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <span>🗑️</span>
                                  )}
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Reset database button */}
                    <div className="pt-3 border-t border-zinc-200/60 flex items-center justify-between text-[10px] text-zinc-400">
                      <span>* جميع العمليات تتم مباشرة عبر قاعدة البيانات السحابية.</span>
                      <button
                        type="button"
                        onClick={handleResetKeys}
                        className="text-rose-600 hover:text-rose-700 font-bold hover:underline cursor-pointer"
                      >
                        إعادة تهيئة المفاتيح الافتراضية ⚠️
                      </button>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}



      {/* 4. Developer and App Information */}
      {activeView !== 'print' && (
        <div className="bg-gradient-to-l from-brand-emerald-dark to-brand-emerald rounded-2xl p-6 text-white border border-brand-gold/20 custom-shadow">
          <h3 className="text-base font-bold text-brand-gold-light border-b border-white/10 pb-3 mb-4 flex items-center gap-2">
            <User className="w-5 h-5 text-brand-gold-light" />
            معلومات التطبيق
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="space-y-3 font-sans">
              <div
                onMouseDown={startHoldDeveloper}
                onMouseUp={cancelHoldDeveloper}
                onMouseLeave={cancelHoldDeveloper}
                onTouchStart={startHoldDeveloper}
                onTouchEnd={cancelHoldDeveloper}
                className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 border border-transparent transition-all duration-300 cursor-pointer select-none"
              >
                <div className="p-2 bg-white/10 rounded-xl border border-white/10 text-brand-gold-light shrink-0">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-zinc-300">مطور البرنامج</p>
                  <p className="text-sm font-bold text-white">أبو أُسيد</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/10 rounded-xl border border-white/10 text-brand-gold-light shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-zinc-300">البريد الإلكتروني للتواصل والدعم العلمي</p>
                  <a href="mailto:abuosid773@gmail.com" className="text-sm font-bold text-white hover:text-brand-gold-light transition-colors underline">
                    abuosid773@gmail.com
                  </a>
                </div>
              </div>
            </div>

            <div className="p-4 bg-white/5 border border-white/10 rounded-xl space-y-2.5 text-right font-sans">
              <div className="flex items-center gap-1.5 text-brand-gold-light text-xs font-bold">
                <ShieldCheck className="w-4 h-4" />
                <span>حقوق التدوين والملكية</span>
              </div>
              <p className="text-xs text-zinc-200 leading-relaxed font-sans">
                هذا التطبيق مخصص للطلبة والباحثين لتقييد وتدوين وحل الفوائد والاستشكالات العلمية، ومصمم ليوفر أعلى سبل الراحة والخصوصية على الهواتف والأجهزة الذكية.
              </p>
              <div className="text-[10px] text-zinc-300 pt-1.5 border-t border-white/5 flex items-center justify-between">
                <span>الإصدار الحالي: v1.0.0</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Request Activation Code Modal (WhatsApp & Email options) */}
      <RequestCodeModal
        isOpen={showRequestCodeModal}
        onClose={() => setShowRequestCodeModal(false)}
        showToast={showToast}
      />

      {/* Android & Cross-Platform Backup / Restore Modal */}
      <AndroidBackupModal
        isOpen={isAndroidBackupModalOpen}
        onClose={() => setIsAndroidBackupModalOpen(false)}
        backupDataString={currentBackupDataStr}
        onRestoreBackup={(backupStr) => {
          if (onRestoreBackup) {
            onRestoreBackup(backupStr);
          }
        }}
        showToast={showToast}
      />

      {/* Custom Confirmation Modal */}
      {confirmModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-[2px] flex items-center justify-center z-50 p-4 font-sans" id="custom-confirm-modal">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 text-right border border-zinc-200 shadow-2xl space-y-4 relative">
            <h4 className="text-sm font-black text-zinc-900 border-b border-zinc-150 pb-2 flex items-center gap-2">
              <span>{confirmModal.title}</span>
            </h4>
            <p className="text-xs text-zinc-600 leading-relaxed font-bold">{confirmModal.message}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold rounded-lg cursor-pointer transition-colors"
              >
                إلغاء ❌
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="px-4 py-2 bg-brand-emerald hover:bg-brand-emerald-dark text-white text-xs font-bold rounded-lg cursor-pointer transition-colors shadow-sm"
              >
                تأكيد ✅
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
