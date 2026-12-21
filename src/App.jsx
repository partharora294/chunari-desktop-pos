import React, { useState, useEffect, useMemo, useRef } from 'react';
import QRCode from 'qrcode';
import {
  IndianRupee,
  Users,
  BarChart3,
  PlusCircle,
  ShieldCheck,
  Download,
  Lock,
  Trash2,
  Edit3,
  Printer,
  Receipt,
  Settings,
  CheckCircle2,
  ArrowLeft,
  Plus,
  X,
  FolderOpen
} from 'lucide-react';

const STORAGE_KEYS = {
  PROFILE: 'chunari_store_profile_v2',
  SALES: 'chunari_store_sales_v2',
  CREDITORS: 'chunari_store_creditors_v2',
  LEDGER: 'chunari_store_ledger_v2',
  BILL_CUSTOMERS: 'chunari_bill_customers_v3',
  FY_BILL_STATE: 'chunari_fy_bill_state_v4',
  PIN: 'chunari_store_pin_v2',
  LAST_BACKUP: 'chunari_last_backup_v2'
};

const PRODUCT_PRESETS = ['Suit', 'Saree', 'Dress'];
const DISCOUNT_PRESETS = [0, 20, 25, 30];
const PAYMENT_MODES = ['CASH', 'UPI', 'CARD', 'BANK'];

const formatINR = (num) => {
  const val = Number(num) || 0;
  return '₹' + val.toLocaleString('en-IN', { maximumFractionDigits: 2 });
};

const formatDateShort = (iso) => {
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatDateTime = (iso) => {
  const d = new Date(iso);
  return (
    d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) +
    ' • ' +
    d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  );
};

const getLocalDateKey = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getFinancialYearCode = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = dateObj.getMonth();
  const startYear = month >= 3 ? year : year - 1;
  const endYearShort = String((startYear + 1) % 100).padStart(2, '0');
  const startYearShort = String(startYear % 100).padStart(2, '0');
  return `${startYearShort}-${endYearShort}`;
};

const wrapText32 = (text, maxCols = 32) => {
  const paragraphs = String(text || '').split('\n');
  const out = [];
  paragraphs.forEach((p) => {
    const words = p.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return;
    let current = '';
    words.forEach((w) => {
      if (!current) current = w;
      else if (current.length + 1 + w.length <= maxCols) current += ' ' + w;
      else {
        out.push(current);
        current = w;
      }
    });
    if (current) out.push(current);
  });
  return out;
};

const buildNativeEscPosWithHardwareQRs = (receipt, profile) => {
  const ESC = '\x1B';
  const GS = '\x1D';
  const INIT = ESC + '@';
  const ALIGN_LEFT = ESC + 'a\x00';
  const ALIGN_CENTER = ESC + 'a\x01';
  const BOLD_OFF = ESC + 'E\x00';

  const makeEscPosQr = (url, moduleSize = 6) => {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl) return '';
    const len = cleanUrl.length + 3;
    const pL = String.fromCharCode(len & 0xff);
    const pH = String.fromCharCode((len >> 8) & 0xff);

    return (
      GS + '(k\x04\x00\x31\x41\x32\x00' + // Model 2
      GS + '(k\x03\x00\x31\x43' + String.fromCharCode(moduleSize) + // Module size 6
      GS + '(k\x03\x00\x31\x45\x30' + // Error correction L (simpler, easier to scan)
      GS + '(k' + pL + pH + '\x31\x50\x30' + cleanUrl +
      GS + '(k\x03\x00\x31\x51\x30'
    );
  };

  const line = '--------------------------------';
  const doubleLine = '================================';
  const tableHeader = 'ITEM             QTY      AMOUNT';

  const itemsText = receipt.items
    .map((it) => {
      const nameStr = String(it.name || '').slice(0, 15).padEnd(16, ' ');
      const qtyStr = String(it.qty).padStart(4, ' ') + ' ';
      const amtStr = ('Rs.' + Number(it.amount).toFixed(0)).padStart(11, ' ');
      return `${nameStr}${qtyStr}${amtStr}\n  @ Rs.${Number(it.mrp).toFixed(0)}`;
    })
    .join('\n');

  const wrappedAddress = wrapText32(profile.address, 32).join('\n');
  const wrappedReviewNote = profile.reviewQrUrl
    ? wrapText32('Loved shopping with us? Please leave a Google review!', 32).join('\n')
    : '';

  let out = INIT;
  out += ALIGN_CENTER + BOLD_OFF + profile.businessName.toUpperCase() + '\n';
  out += ALIGN_LEFT + wrappedAddress + '\n';

  if (profile.locationQrUrl && profile.locationQrUrl.trim()) {
    out += '\n' + ALIGN_CENTER + makeEscPosQr(profile.locationQrUrl.trim(), 6) + '\n';
    out += 'Scan for Store Location\n' + ALIGN_LEFT;
  }

  out += `Ph: ${profile.contact}\n`;
  if (profile.contact2) out += `Ph: ${profile.contact2}\n`;
  if (profile.gstin) out += `GSTIN: ${profile.gstin}\n`;

  out += doubleLine + '\n';
  out += `BILL NO: ${receipt.invoiceNo}\n`;
  out += `DATE   : ${formatDateTime(receipt.createdAt)}\n`;
  out += `BUYER  : ${receipt.customerName}\n`;
  if (receipt.customerPhone) out += `PHONE  : ${receipt.customerPhone}\n`;
  out += `MODE   : ${receipt.paymentMode}\n`;

  out += line + '\n' + tableHeader + '\n' + line + '\n';
  out += itemsText + '\n' + line + '\n';

  out += `SUBTOTAL         : Rs.${receipt.subtotal.toFixed(2)}\n`;
  if (receipt.discountPercent > 0) {
    out += `DISCOUNT (${receipt.discountPercent}%)   : -Rs.${receipt.discountAmount.toFixed(2)}\n`;
  } else {
    out += 'DISCOUNT (0%)    : Rs.0.00\n';
  }
  out += doubleLine + '\n';
  out += `NET PAYABLE      : Rs.${receipt.netTotal.toFixed(2)}\n`;
  out += doubleLine + '\n';

  out += 'Thank you for shopping with us!\nVisit Again!\n';
  if (profile.reviewQrUrl && profile.reviewQrUrl.trim()) {
    out += '\n' + wrappedReviewNote + '\n';
    out += ALIGN_CENTER + makeEscPosQr(profile.reviewQrUrl.trim(), 6) + '\n' + ALIGN_LEFT;
  }

  out += '\n\n\n';
  return out;
};

const isElectron = typeof window !== 'undefined' && Boolean(window.desktopAPI);

export default function App() {
  const hasLoadedDisk = useRef(false);

  const [storeProfile, setStoreProfile] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.PROFILE));
      return saved ? { contact2: '', locationQrUrl: '', reviewQrUrl: '', ...saved } : null;
    } catch {
      return null;
    }
  });

  const [setupForm, setSetupForm] = useState({
    businessName: 'Chunari The Ethnic Store',
    address: '',
    contact: '',
    contact2: '',
    gstin: '',
    locationQrUrl: '',
    reviewQrUrl: ''
  });
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const [locationQrDataUrl, setLocationQrDataUrl] = useState('');
  const [reviewQrDataUrl, setReviewQrDataUrl] = useState('');

  const [sales, setSales] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.SALES)) || [];
    } catch {
      return [];
    }
  });

  const [creditors, setCreditors] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.CREDITORS)) || [];
    } catch {
      return [];
    }
  });

  const [ledgerEntries, setLedgerEntries] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.LEDGER)) || [];
    } catch {
      return [];
    }
  });

  const [billCustomers, setBillCustomers] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.BILL_CUSTOMERS)) || [];
    } catch {
      return [];
    }
  });

  const [fyBillState, setFyBillState] = useState(() => {
    const currentFy = getFinancialYearCode();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.FY_BILL_STATE));
      if (saved && saved.fy === currentFy && typeof saved.seq === 'number') {
        return saved;
      }
      return { fy: currentFy, seq: 1 };
    } catch {
      return { fy: currentFy, seq: 1 };
    }
  });

  const [savedPin] = useState(() => localStorage.getItem(STORAGE_KEYS.PIN) || '');
  const [isUnlocked, setIsUnlocked] = useState(() => !localStorage.getItem(STORAGE_KEYS.PIN));
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [activeTab, setActiveTab] = useState('bill');
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [toast, setToast] = useState(null);

  // Billing Tab State
  const [selectedProductType, setSelectedProductType] = useState('Suit');
  const [customProductName, setCustomProductName] = useState('');
  const [itemMrp, setItemMrp] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [billItems, setBillItems] = useState([]);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [billCustomerName, setBillCustomerName] = useState('');
  const [billCustomerPhone, setBillCustomerPhone] = useState('');
  const [billPaymentMode, setBillPaymentMode] = useState('CASH');
  const [generatedReceipt, setGeneratedReceipt] = useState(null);

  // Quick Sale Tab State
  const [quickModeType, setQuickModeType] = useState('SALE');
  const [saleAmount, setSaleAmount] = useState('');
  const [saleNote, setSaleNote] = useState('');
  const [editingSale, setEditingSale] = useState(null);

  // Credit Tab State
  const [creditName, setCreditName] = useState('');
  const [creditPhone, setCreditPhone] = useState('');
  const [creditAmount, setCreditAmount] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [selectedCreditorId, setSelectedCreditorId] = useState(null);

  // Ledgers Tab State
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerSort, setLedgerSort] = useState('due_desc');
  const [activeCreditorId, setActiveCreditorId] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [paymentNote, setPaymentNote] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  // Dashboard Tab State
  const [chartRange] = useState(7);
  const [selectedDashboardDate, setSelectedDashboardDate] = useState(() => getLocalDateKey());

  // Load real-time DB from C:\ChunariEthnicStore\database.json on Desktop Launch
  useEffect(() => {
    if (!isElectron) {
      hasLoadedDisk.current = true;
      return;
    }
    window.desktopAPI.loadDB().then((disk) => {
      if (disk) {
        if (disk.storeProfile) setStoreProfile(disk.storeProfile);
        if (Array.isArray(disk.sales)) setSales(disk.sales);
        if (Array.isArray(disk.creditors)) setCreditors(disk.creditors);
        if (Array.isArray(disk.ledgerEntries)) setLedgerEntries(disk.ledgerEntries);
        if (Array.isArray(disk.billCustomers)) setBillCustomers(disk.billCustomers);
        if (disk.fyBillState) setFyBillState(disk.fyBillState);
      }
      hasLoadedDisk.current = true;
    });
  }, []);

  // Real-Time Auto-Sync every change to C:\ChunariEthnicStore\database.json + CSVs
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.SALES, JSON.stringify(sales));
    localStorage.setItem(STORAGE_KEYS.CREDITORS, JSON.stringify(creditors));
    localStorage.setItem(STORAGE_KEYS.LEDGER, JSON.stringify(ledgerEntries));
    localStorage.setItem(STORAGE_KEYS.BILL_CUSTOMERS, JSON.stringify(billCustomers));
    localStorage.setItem(STORAGE_KEYS.FY_BILL_STATE, JSON.stringify(fyBillState));
    if (storeProfile) {
      localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(storeProfile));
    }

    if (isElectron && hasLoadedDisk.current) {
      window.desktopAPI.saveDB({
        app: 'Chunari-The-Ethnic-Store-Desktop',
        updated_at: new Date().toISOString(),
        storeProfile,
        fyBillState,
        sales,
        creditors,
        ledgerEntries,
        billCustomers
      });
    }
  }, [storeProfile, fyBillState, sales, creditors, ledgerEntries, billCustomers]);

  // Generate QR preview images locally
  useEffect(() => {
    if (!storeProfile) return;
    if (storeProfile.locationQrUrl && storeProfile.locationQrUrl.trim()) {
      QRCode.toDataURL(storeProfile.locationQrUrl.trim(), {
        width: 220,
        margin: 1,
        errorCorrectionLevel: 'L',
        color: { dark: '#000000', light: '#ffffff' }
      })
        .then(setLocationQrDataUrl)
        .catch(() => setLocationQrDataUrl(''));
    } else {
      setLocationQrDataUrl('');
    }

    if (storeProfile.reviewQrUrl && storeProfile.reviewQrUrl.trim()) {
      QRCode.toDataURL(storeProfile.reviewQrUrl.trim(), {
        width: 220,
        margin: 1,
        errorCorrectionLevel: 'L',
        color: { dark: '#000000', light: '#ffffff' }
      })
        .then(setReviewQrDataUrl)
        .catch(() => setReviewQrDataUrl(''));
    } else {
      setReviewQrDataUrl('');
    }
  }, [storeProfile]);

  const triggerToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2800);
  };

  const getActiveFyAndSeq = () => {
    const currentFy = getFinancialYearCode();
    if (fyBillState.fy !== currentFy) {
      return { fy: currentFy, seq: 1 };
    }
    return fyBillState;
  };

  const activeFyInfo = getActiveFyAndSeq();

  const handleSaveStoreProfile = (e) => {
    e.preventDefault();
    if (!setupForm.businessName.trim() || !setupForm.address.trim() || !setupForm.contact.trim()) {
      triggerToast('Enter Business Name, Address & Primary Phone', 'error');
      return;
    }
    const cleanProfile = {
      businessName: setupForm.businessName.trim(),
      address: setupForm.address.trim(),
      contact: setupForm.contact.trim(),
      contact2: (setupForm.contact2 || '').trim(),
      gstin: (setupForm.gstin || '').trim().toUpperCase(),
      locationQrUrl: (setupForm.locationQrUrl || '').trim(),
      reviewQrUrl: (setupForm.reviewQrUrl || '').trim()
    };
    setStoreProfile(cleanProfile);
    setIsEditingProfile(false);
    triggerToast('Store details & QR links saved to C:\\ChunariEthnicStore');
  };

  const handleUnlock = (e) => {
    e.preventDefault();
    if (pinInput === savedPin) {
      setIsUnlocked(true);
      setPinInput('');
      setPinError('');
    } else {
      setPinError('Incorrect 4-digit PIN');
      setPinInput('');
    }
  };

  const handleAddBillItem = (e) => {
    e.preventDefault();
    const productName =
      selectedProductType === 'CUSTOM' ? customProductName.trim() : selectedProductType;
    const mrp = parseFloat(itemMrp);
    const qty = Math.max(1, parseInt(itemQty, 10) || 1);

    if (!productName) return triggerToast('Enter custom product name', 'error');
    if (!mrp || mrp <= 0) return triggerToast('Enter valid MRP amount', 'error');

    setBillItems((prev) => [
      ...prev,
      {
        id: 'item_' + Date.now() + Math.random().toString(36).slice(2, 5),
        name: productName,
        mrp,
        qty,
        amount: mrp * qty
      }
    ]);
    setItemMrp('');
    setItemQty('1');
    if (selectedProductType === 'CUSTOM') setCustomProductName('');
  };

  const handleRemoveBillItem = (id) => {
    setBillItems((prev) => prev.filter((item) => item.id !== id));
  };

  const billTotals = useMemo(() => {
    const subtotal = billItems.reduce((sum, item) => sum + item.amount, 0);
    const discountAmount = Math.round((subtotal * discountPercent) / 100);
    const netTotal = Math.max(0, subtotal - discountAmount);
    return { subtotal, discountAmount, netTotal };
  }, [billItems, discountPercent]);

  const handleDirectBluetoothPrint = async (receiptOverride = null) => {
    const targetReceipt = receiptOverride || generatedReceipt;
    if (!targetReceipt) return;
    if (isElectron) {
      const rawData = buildNativeEscPosWithHardwareQRs(targetReceipt, storeProfile);
      const res = await window.desktopAPI.printBluetooth(rawData, 'COM4');
      if (res.ok) {
        triggerToast('Printed directly via Bluetooth (COM4)');
      } else {
        triggerToast(`Print notice: ${res.error}`, 'error');
      }
    } else {
      window.print();
    }
  };

  const handleGenerateBill = () => {
    if (billItems.length === 0) {
      return triggerToast('Add at least one product to generate bill', 'error');
    }

    const cleanCustName = billCustomerName.trim();
    const cleanCustPhone = billCustomerPhone.replace(/\D/g, '');
    if (cleanCustPhone && cleanCustPhone.length !== 10) {
      return triggerToast('Customer phone must be 10 digits (or leave empty)', 'error');
    }

    const nowIso = new Date().toISOString();
    const { fy, seq } = getActiveFyAndSeq();
    const invoiceNo = `INV-${fy}-${String(seq).padStart(4, '0')}`;

    if (cleanCustName && cleanCustPhone.length === 10) {
      const exists = billCustomers.some(
        (c) =>
          c.name.trim().toLowerCase() === cleanCustName.toLowerCase() &&
          c.phone === cleanCustPhone
      );
      if (!exists) {
        setBillCustomers((prev) => [
          { id: 'cust_' + Date.now(), name: cleanCustName, phone: cleanCustPhone, added_at: nowIso },
          ...prev
        ]);
      }
    }

    const receiptObj = {
      invoiceNo,
      createdAt: nowIso,
      customerName: cleanCustName || 'Walk-in Customer',
      customerPhone: cleanCustPhone || '',
      items: billItems,
      subtotal: billTotals.subtotal,
      discountPercent,
      discountAmount: billTotals.discountAmount,
      netTotal: billTotals.netTotal,
      paymentMode: billPaymentMode
    };

    const itemSummary = billItems.map((i) => `${i.name} x${i.qty}`).join(', ');
    setSales((prev) => [
      {
        id: 'sale_' + Date.now(),
        type: 'SALE',
        amount: billTotals.netTotal,
        payment_mode: billPaymentMode,
        note: `${invoiceNo}: ${itemSummary}${discountPercent > 0 ? ` (${discountPercent}% Off)` : ''}`,
        created_at: nowIso,
        receipt: receiptObj
      },
      ...prev
    ]);

    setFyBillState({ fy, seq: seq + 1 });
    setGeneratedReceipt(receiptObj);
    setBillItems([]);
    setDiscountPercent(0);
    setBillCustomerName('');
    setBillCustomerPhone('');
    triggerToast(`Bill ${invoiceNo} saved — Printing via COM4...`);

    setTimeout(() => {
      handleDirectBluetoothPrint(receiptObj);
    }, 150);
  };

  const handleRecordQuickEntry = (mode) => {
    const amt = parseFloat(saleAmount);
    if (!amt || amt <= 0) return triggerToast('Enter a valid amount', 'error');

    const isReturn = quickModeType === 'RETURN';
    setSales((prev) => [
      {
        id: 'sale_' + Date.now(),
        type: isReturn ? 'RETURN' : 'SALE',
        amount: amt,
        payment_mode: isReturn ? 'CASH' : mode,
        note: saleNote.trim() || (isReturn ? 'Product Return (Cash Refunded)' : 'Quick Apparel Sale'),
        created_at: new Date().toISOString()
      },
      ...prev
    ]);
    setSaleAmount('');
    setSaleNote('');
    if (isReturn) {
      setQuickModeType('SALE');
      triggerToast(`Cash Return of ${formatINR(amt)} deducted`);
    } else {
      triggerToast(`${formatINR(amt)} recorded via ${mode}`);
    }
  };

  const handleSaveEditedSale = (e) => {
    e.preventDefault();
    if (!editingSale) return;
    const amt = parseFloat(editingSale.amount);
    if (!amt || amt <= 0) return triggerToast('Enter valid amount', 'error');
    setSales((prev) =>
      prev.map((s) =>
        s.id === editingSale.id
          ? {
              ...s,
              amount: amt,
              payment_mode: editingSale.type === 'RETURN' ? 'CASH' : editingSale.payment_mode,
              note: editingSale.note.trim() || s.note
            }
          : s
      )
    );
    setEditingSale(null);
    triggerToast('Entry updated');
  };

  const handleDeleteSale = (id) => {
    if (window.confirm('Delete this entry permanently?')) {
      setSales((prev) => prev.filter((s) => s.id !== id));
      triggerToast('Entry deleted', 'info');
    }
  };

  const matchingCreditors = useMemo(() => {
    const qName = creditName.trim().toLowerCase();
    const qPhone = creditPhone.trim();
    if (!qName && !qPhone) return [];
    return creditors.filter(
      (c) => (qName && c.name.toLowerCase().includes(qName)) || (qPhone && c.phone.includes(qPhone))
    );
  }, [creditors, creditName, creditPhone]);

  const handleRecordCredit = (e) => {
    e.preventDefault();
    const name = creditName.trim();
    const phone = creditPhone.replace(/\D/g, '');
    const amt = parseFloat(creditAmount);

    if (!name) return triggerToast('Enter buyer name', 'error');
    if (phone.length !== 10) return triggerToast('Enter valid 10-digit mobile number', 'error');
    if (!amt || amt <= 0) return triggerToast('Enter valid credit amount', 'error');

    const now = new Date().toISOString();
    const target =
      creditors.find((c) => c.id === selectedCreditorId) || creditors.find((c) => c.phone === phone);

    let creditorId;
    let newBalance;

    if (target) {
      creditorId = target.id;
      newBalance = target.total_due + amt;
      setCreditors((prev) =>
        prev.map((c) => (c.id === creditorId ? { ...c, name, total_due: newBalance, updated_at: now } : c))
      );
    } else {
      creditorId = 'cred_' + Date.now();
      newBalance = amt;
      setCreditors((prev) => [
        { id: creditorId, name, phone, total_due: newBalance, created_at: now, updated_at: now },
        ...prev
      ]);
    }

    setLedgerEntries((prev) => [
      {
        id: 'led_' + Date.now(),
        creditor_id: creditorId,
        type: 'CREDIT_GIVEN',
        amount: amt,
        balance_after: newBalance,
        note: creditNote.trim() || 'Ethnic Wear Credit Sale',
        created_at: now
      },
      ...prev
    ]);
    setCreditName('');
    setCreditPhone('');
    setCreditAmount('');
    setCreditNote('');
    setSelectedCreditorId(null);
    triggerToast(`Ledger updated for ${name} (+${formatINR(amt)})`);
  };

  const handleRecordRepayment = (e) => {
    e.preventDefault();
    const amt = parseFloat(paymentAmount);
    const creditor = creditors.find((c) => c.id === activeCreditorId);
    if (!creditor) return;
    if (!amt || amt <= 0) return triggerToast('Enter valid payment amount', 'error');

    const now = new Date().toISOString();
    const updatedDue = Math.max(0, creditor.total_due - amt);
    const customNote = paymentNote.trim();

    setCreditors((prev) =>
      prev.map((c) => (c.id === creditor.id ? { ...c, total_due: updatedDue, updated_at: now } : c))
    );

    setLedgerEntries((prev) => [
      {
        id: 'led_' + Date.now(),
        creditor_id: creditor.id,
        type: 'PAYMENT_RECEIVED',
        payment_mode: paymentMode,
        amount: amt,
        balance_after: updatedDue,
        note: customNote ? `Payment Received (${paymentMode}) - ${customNote}` : `Payment Received (${paymentMode})`,
        created_at: now
      },
      ...prev
    ]);

    setSales((prev) => [
      {
        id: 'sale_cred_' + Date.now(),
        type: 'CREDIT_RECEIPT',
        amount: amt,
        payment_mode: paymentMode,
        note: `Credit Payment Receipt: ${creditor.name}${customNote ? ` (${customNote})` : ''}`,
        created_at: now
      },
      ...prev
    ]);

    setPaymentAmount('');
    setPaymentNote('');
    setPaymentMode('CASH');
    setShowPaymentModal(false);
    triggerToast(`Received ${formatINR(amt)} (${paymentMode}) & synced to Quick Sale`);
  };

  const saveExport = async (filename, content, mimeType) => {
    if (isElectron) {
      const res = await window.desktopAPI.exportFile(filename, content);
      if (res.ok) triggerToast(`Saved to ${res.filePath}`);
      else triggerToast(res.error || 'Export error', 'error');
    } else {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      triggerToast(`${filename} exported`);
    }
  };

  const handleImportJSON = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(evt.target.result);
        if (!Array.isArray(parsed.sales) || !Array.isArray(parsed.creditors)) {
          throw new Error('Invalid backup format');
        }
        if (window.confirm(`Restore ${parsed.sales.length} sales and ${parsed.creditors.length} customer ledgers?`)) {
          setSales(parsed.sales);
          setCreditors(parsed.creditors);
          setLedgerEntries(parsed.ledgerEntries || []);
          if (Array.isArray(parsed.billCustomers)) setBillCustomers(parsed.billCustomers);
          if (parsed.fyBillState) setFyBillState(parsed.fyBillState);
          if (parsed.storeProfile) setStoreProfile({ contact2: '', locationQrUrl: '', reviewQrUrl: '', ...parsed.storeProfile });
          triggerToast('Database restored & synced to C:\\ChunariEthnicStore');
          setShowBackupModal(false);
        }
      } catch {
        triggerToast('Invalid backup file', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const todayKey = getLocalDateKey();
  const todayQuickList = useMemo(
    () => sales.filter((s) => getLocalDateKey(new Date(s.created_at)) === todayKey),
    [sales, todayKey]
  );

  const selectedDateDetails = useMemo(() => {
    const dayTx = sales.filter((s) => getLocalDateKey(new Date(s.created_at)) === selectedDashboardDate);
    const dayCredit = ledgerEntries.filter(
      (l) => l.type === 'CREDIT_GIVEN' && getLocalDateKey(new Date(l.created_at)) === selectedDashboardDate
    );
    const grossCash = dayTx.filter((s) => s.type !== 'RETURN' && s.payment_mode === 'CASH').reduce((a, s) => a + s.amount, 0);
    const cashReturns = dayTx.filter((s) => s.type === 'RETURN').reduce((a, s) => a + s.amount, 0);
    const netCashInHand = grossCash - cashReturns;
    const upi = dayTx.filter((s) => s.type !== 'RETURN' && s.payment_mode === 'UPI').reduce((a, s) => a + s.amount, 0);
    const card = dayTx.filter((s) => s.type !== 'RETURN' && s.payment_mode === 'CARD').reduce((a, s) => a + s.amount, 0);
    const bank = dayTx.filter((s) => s.type !== 'RETURN' && s.payment_mode === 'BANK').reduce((a, s) => a + s.amount, 0);
    const creditTotal = dayCredit.reduce((a, l) => a + l.amount, 0);
    return {
      transactions: dayTx,
      netCashInHand,
      upi,
      card,
      bank,
      creditTotal,
      netDayTotal: netCashInHand + upi + card + bank + creditTotal
    };
  }, [sales, ledgerEntries, selectedDashboardDate]);

  const analytics = useMemo(() => {
    const totalPendingCredit = creditors.reduce((acc, c) => acc + c.total_due, 0);
    const allGrossCash = sales.filter((s) => s.type !== 'RETURN' && s.payment_mode === 'CASH').reduce((a, s) => a + s.amount, 0);
    const allCashReturns = sales.filter((s) => s.type === 'RETURN').reduce((a, s) => a + s.amount, 0);
    const totalCreditIssued = ledgerEntries.filter((l) => l.type === 'CREDIT_GIVEN').reduce((a, l) => a + l.amount, 0);
    const totalRecovered = ledgerEntries.filter((l) => l.type === 'PAYMENT_RECEIVED').reduce((a, l) => a + l.amount, 0);
    const recoveryRate = totalCreditIssued > 0 ? Math.round((totalRecovered / totalCreditIssued) * 100) : 100;

    const days = [];
    for (let i = chartRange - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getLocalDateKey(d);
      const daySales = sales.filter((s) => getLocalDateKey(new Date(s.created_at)) === key);
      const dayCash =
        daySales.filter((s) => s.type !== 'RETURN' && s.payment_mode === 'CASH').reduce((a, b) => a + b.amount, 0) -
        daySales.filter((s) => s.type === 'RETURN').reduce((a, b) => a + b.amount, 0);
      const dayDigital = daySales
        .filter((s) => s.type !== 'RETURN' && ['UPI', 'CARD', 'BANK'].includes(s.payment_mode))
        .reduce((a, b) => a + b.amount, 0);
      const dayCredit = ledgerEntries
        .filter((l) => l.type === 'CREDIT_GIVEN' && getLocalDateKey(new Date(l.created_at)) === key)
        .reduce((a, b) => a + b.amount, 0);
      days.push({
        key,
        label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        total: Math.max(0, dayCash + dayDigital + dayCredit)
      });
    }

    const activeDebtors = [...creditors].filter((c) => c.total_due > 0).sort((a, b) => b.total_due - a.total_due);
    return {
      totalPendingCredit,
      netCashInHandAllTime: allGrossCash - allCashReturns,
      recoveryRate,
      days,
      maxDailyTotal: Math.max(...days.map((d) => d.total), 1),
      top5Debtors: activeDebtors.slice(0, 5),
      maxDebtorDue: activeDebtors.length > 0 ? activeDebtors[0].total_due : 1
    };
  }, [sales, creditors, ledgerEntries, chartRange]);

  const filteredCreditors = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    const list = creditors.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q));
    if (ledgerSort === 'due_desc') list.sort((a, b) => b.total_due - a.total_due);
    else if (ledgerSort === 'recent') list.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
    else list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [creditors, ledgerSearch, ledgerSort]);

  if (!storeProfile || isEditingProfile) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6">
        <div className="bg-slate-800 border border-slate-700 rounded-3xl p-7 w-full max-w-lg space-y-5 shadow-2xl">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-rose-400">Windows Desktop POS Setup</span>
            <h1 className="text-2xl font-extrabold text-white mt-0.5">Chunari The Ethnic Store</h1>
            <p className="text-xs text-slate-400 mt-1">All data auto-saves in real time to <code>C:\ChunariEthnicStore\</code></p>
          </div>
          <form onSubmit={handleSaveStoreProfile} className="space-y-3">
            <input type="text" value={setupForm.businessName} onChange={(e) => setSetupForm({ ...setupForm, businessName: e.target.value })} placeholder="Business Name *" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm" />
            <textarea rows={2} value={setupForm.address} onChange={(e) => setSetupForm({ ...setupForm, address: e.target.value })} placeholder="Shop Address *" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <input type="tel" value={setupForm.contact} onChange={(e) => setSetupForm({ ...setupForm, contact: e.target.value })} placeholder="Primary Phone *" className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm" />
              <input type="tel" value={setupForm.contact2 || ''} onChange={(e) => setSetupForm({ ...setupForm, contact2: e.target.value })} placeholder="Second Phone (Opt.)" className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm" />
            </div>
            <input type="text" value={setupForm.gstin || ''} onChange={(e) => setSetupForm({ ...setupForm, gstin: e.target.value })} placeholder="GSTIN (Optional)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm uppercase" />
            <input type="url" value={setupForm.locationQrUrl || ''} onChange={(e) => setSetupForm({ ...setupForm, locationQrUrl: e.target.value })} placeholder="Shop Location Short URL (https://maps.app.goo.gl/...)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs" />
            <input type="url" value={setupForm.reviewQrUrl || ''} onChange={(e) => setSetupForm({ ...setupForm, reviewQrUrl: e.target.value })} placeholder="Google Review Short URL (https://g.page/r/...)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs" />
            <div className="flex gap-2 pt-2">
              {storeProfile && <button type="button" onClick={() => setIsEditingProfile(false)} className="flex-1 py-3 rounded-xl bg-slate-700 font-bold text-sm">Cancel</button>}
              <button type="submit" className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 font-bold text-sm">Save & Launch Desktop POS</button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6">
        <Lock className="w-12 h-12 text-rose-500 mb-3" />
        <h1 className="text-xl font-bold">{storeProfile.businessName}</h1>
        <form onSubmit={handleUnlock} className="w-64 mt-5 space-y-3">
          <input type="password" maxLength={4} value={pinInput} onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))} placeholder="••••" className="w-full text-center text-3xl tracking-[0.5em] py-3 rounded-xl bg-slate-800 border border-slate-700 text-white" autoFocus />
          {pinError && <p className="text-rose-400 text-xs text-center">{pinError}</p>}
          <button type="submit" className="w-full py-3 rounded-xl bg-rose-600 font-bold">Unlock Counter</button>
        </form>
      </div>
    );
  }

  const activeCreditor = creditors.find((c) => c.id === activeCreditorId);
  const activeCreditorEntries = ledgerEntries.filter((l) => l.creditor_id === activeCreditorId);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex">
      {/* LEFT DESKTOP SIDEBAR */}
      <aside className="w-60 bg-slate-900 text-white flex flex-col shrink-0 no-print">
        <div className="p-5 border-b border-slate-800">
          <h1 className="text-base font-extrabold leading-tight">{storeProfile.businessName}</h1>
          <p className="text-[11px] text-emerald-400 mt-1 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Auto-Saved to C:\
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">FY {activeFyInfo.fy} • Raw ESC/POS (COM4)</p>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {[
            { id: 'bill', label: 'Bill Print (COM4)', icon: Receipt },
            { id: 'sale', label: 'Quick Sale & Returns', icon: IndianRupee },
            { id: 'credit', label: 'Credit Entry (Udhaar)', icon: PlusCircle },
            { id: 'ledgers', label: 'Customer Ledgers', icon: Users },
            { id: 'dashboard', label: 'Analytics Dashboard', icon: BarChart3 }
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'ledgers') setActiveCreditorId(null);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                  activeTab === item.id ? 'bg-rose-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-1.5">
          {isElectron && (
            <button
              onClick={() => window.desktopAPI.openDataFolder()}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-emerald-300"
            >
              <FolderOpen className="w-4 h-4" /> Open C:\ Backup Folder
            </button>
          )}
          <button
            onClick={() => setShowBackupModal(true)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            <Download className="w-4 h-4" /> Backup & CSV Exports
          </button>
          <button
            onClick={() => {
              setSetupForm(storeProfile);
              setIsEditingProfile(true);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            <Settings className="w-4 h-4" /> Store & QR Settings
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT WORKSPACE */}
      <div className="flex-1 p-6 overflow-y-auto">
        {toast && (
          <div className={`fixed top-5 right-5 z-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 no-print ${toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-slate-900 text-white'}`}>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{toast.msg}</span>
          </div>
        )}

        {/* TAB 1: BILL PRINT (RAW ESC/POS BLUETOOTH COM4) */}
        {activeTab === 'bill' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl">
            <div className="space-y-4 no-print">
              <form onSubmit={handleAddBillItem} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
                <div className="flex justify-between items-center">
                  <h2 className="text-sm font-extrabold text-slate-800">1. Add Product to Bill</h2>
                  <span className="text-xs font-bold text-rose-600">INV-{activeFyInfo.fy}-{String(activeFyInfo.seq).padStart(4, '0')}</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {PRODUCT_PRESETS.map((p) => (
                    <button key={p} type="button" onClick={() => setSelectedProductType(p)} className={`py-2 rounded-xl text-xs font-bold border ${selectedProductType === p ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-50 text-slate-700 border-slate-200'}`}>{p}</button>
                  ))}
                  <button type="button" onClick={() => setSelectedProductType('CUSTOM')} className={`py-2 rounded-xl text-xs font-bold border ${selectedProductType === 'CUSTOM' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200'}`}>+ Custom</button>
                </div>
                {selectedProductType === 'CUSTOM' && (
                  <input type="text" value={customProductName} onChange={(e) => setCustomProductName(e.target.value)} placeholder="Custom product name..." className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl" autoFocus />
                )}
                <div className="grid grid-cols-3 gap-2">
                  <input type="number" value={itemMrp} onChange={(e) => setItemMrp(e.target.value)} placeholder="MRP (₹)" className="col-span-2 px-3 py-2.5 text-lg font-extrabold bg-slate-50 border border-slate-200 rounded-xl" />
                  <input type="number" min="1" value={itemQty} onChange={(e) => setItemQty(e.target.value)} placeholder="Qty" className="px-3 py-2.5 text-lg font-extrabold text-center bg-slate-50 border border-slate-200 rounded-xl" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" /> Add Item</button>
              </form>

              {billItems.length > 0 && (
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
                  <h3 className="text-sm font-extrabold text-slate-800">2. Discount, Customer & Print</h3>
                  <div className="divide-y divide-slate-100">
                    {billItems.map((it) => (
                      <div key={it.id} className="py-2 flex justify-between items-center text-sm">
                        <div><strong>{it.name}</strong> <span className="text-xs text-slate-500">({it.qty} × {formatINR(it.mrp)})</span></div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold">{formatINR(it.amount)}</span>
                          <button onClick={() => handleRemoveBillItem(it.id)} className="text-slate-400 hover:text-rose-600"><X className="w-4 h-4" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {DISCOUNT_PRESETS.map((pct) => (
                      <button key={pct} type="button" onClick={() => setDiscountPercent(pct)} className={`py-2 rounded-xl text-xs font-bold border ${discountPercent === pct ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 border-slate-200'}`}>{pct === 0 ? 'No Disc' : `${pct}% OFF`}</button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" value={billCustomerName} onChange={(e) => setBillCustomerName(e.target.value)} placeholder="Customer Name (Opt.)" className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                    <input type="tel" maxLength={10} value={billCustomerPhone} onChange={(e) => setBillCustomerPhone(e.target.value.replace(/\D/g, ''))} placeholder="10-Digit Phone (Opt.)" className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  </div>
                  <select value={billPaymentMode} onChange={(e) => setBillPaymentMode(e.target.value)} className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl">
                    {PAYMENT_MODES.map((m) => <option key={m} value={m}>Payment Mode: {m}</option>)}
                  </select>
                  <div className="bg-slate-50 p-3 rounded-xl text-xs space-y-1">
                    <div className="flex justify-between"><span>Subtotal</span><span className="font-bold">{formatINR(billTotals.subtotal)}</span></div>
                    <div className="flex justify-between text-emerald-700"><span>Discount ({discountPercent}%)</span><span className="font-bold">-{formatINR(billTotals.discountAmount)}</span></div>
                    <div className="flex justify-between text-base font-extrabold pt-1 border-t border-slate-200"><span>Final Total</span><span>{formatINR(billTotals.netTotal)}</span></div>
                  </div>
                  <button type="button" onClick={handleGenerateBill} className="w-full py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm">
                    <Printer className="w-4 h-4" /> Generate & Print Raw ESC/POS (COM4)
                  </button>
                </div>
              )}
            </div>

            {/* 58mm LIVE THERMAL RECEIPT PREVIEW */}
            <div className="space-y-3">
              <div id="thermal-receipt-print-area" className="bg-white border border-slate-300 rounded-xl p-3 mx-auto w-[260px] shadow-md text-black font-mono text-[10.5px] leading-snug">
                <div className="space-y-0.5 pb-1.5 border-b-2 border-double border-black">
                  <p className="uppercase text-center font-normal pb-0.5">{storeProfile.businessName}</p>
                  <p className="break-words">{storeProfile.address}</p>
                  {locationQrDataUrl && (
                    <div className="py-1.5 flex flex-col items-center">
                      <img src={locationQrDataUrl} alt="Location QR" className="w-[110px] h-[110px]" />
                      <span className="text-[9px] mt-0.5">Scan for Store Location</span>
                    </div>
                  )}
                  <p>Ph: {storeProfile.contact}</p>
                  {storeProfile.contact2 && <p>Ph: {storeProfile.contact2}</p>}
                  {storeProfile.gstin && <p>GSTIN: {storeProfile.gstin}</p>}
                </div>

                {generatedReceipt ? (
                  <>
                    <div className="py-1.5 border-b border-dashed border-black space-y-0.5">
                      <p>BILL NO: {generatedReceipt.invoiceNo}</p>
                      <p>DATE   : {formatDateTime(generatedReceipt.createdAt)}</p>
                      <p className="break-words">BUYER  : {generatedReceipt.customerName}</p>
                      {generatedReceipt.customerPhone && <p>PHONE  : {generatedReceipt.customerPhone}</p>}
                      <p>MODE   : {generatedReceipt.paymentMode}</p>
                    </div>
                    <div className="py-1.5 border-b border-dashed border-black">
                      <div className="flex font-bold pb-1 border-b border-black">
                        <span className="w-[48%]">ITEM</span>
                        <span className="w-[16%] text-right">QTY</span>
                        <span className="w-[36%] text-right">AMOUNT</span>
                      </div>
                      {generatedReceipt.items.map((it) => (
                        <div key={it.id} className="py-1 flex items-start">
                          <div className="w-[48%] pr-1 break-words">
                            <span>{it.name}</span>
                            <span className="block text-[9px]">@ Rs.{it.mrp.toFixed(0)}</span>
                          </div>
                          <span className="w-[16%] text-right">{it.qty}</span>
                          <span className="w-[36%] text-right">Rs.{it.amount.toFixed(0)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="py-1.5 border-b-2 border-double border-black space-y-0.5">
                      <div className="flex justify-between"><span>SUBTOTAL</span><span>: Rs.{generatedReceipt.subtotal.toFixed(2)}</span></div>
                      <div className="flex justify-between"><span>DISC ({generatedReceipt.discountPercent}%)</span><span>: -Rs.{generatedReceipt.discountAmount.toFixed(2)}</span></div>
                      <div className="flex justify-between font-bold pt-1 border-t border-black"><span>NET PAYABLE</span><span>: Rs.{generatedReceipt.netTotal.toFixed(2)}</span></div>
                    </div>
                  </>
                ) : (
                  <p className="py-8 text-center text-slate-400 text-[10px]">Add items & generate bill to preview and auto-print raw ESC/POS via COM4.</p>
                )}

                <div className="pt-1.5 space-y-1">
                  <p>Thank you for shopping with us!</p>
                  <p>Visit Again!</p>
                  {reviewQrDataUrl && (
                    <div className="pt-1.5 border-t border-dotted border-black space-y-1">
                      <p className="text-[9.5px] break-words">Loved shopping with us? Please leave a Google review!</p>
                      <div className="flex justify-center"><img src={reviewQrDataUrl} alt="Review QR" className="w-[110px] h-[110px]" /></div>
                    </div>
                  )}
                </div>
              </div>
              {generatedReceipt && (
                <button onClick={() => handleDirectBluetoothPrint(generatedReceipt)} className="w-[260px] mx-auto block py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold no-print">
                  Reprint Last Bill (COM4)
                </button>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: QUICK SALE & RETURNS */}
        {activeTab === 'sale' && (
          <div className="max-w-3xl space-y-4">
            <div className="grid grid-cols-2 gap-2 bg-slate-200 p-1 rounded-2xl w-96">
              <button onClick={() => setQuickModeType('SALE')} className={`py-2 rounded-xl text-xs font-bold ${quickModeType === 'SALE' ? 'bg-white shadow-sm' : ''}`}>+ New Quick Sale</button>
              <button onClick={() => setQuickModeType('RETURN')} className={`py-2 rounded-xl text-xs font-bold ${quickModeType === 'RETURN' ? 'bg-rose-600 text-white shadow-sm' : ''}`}>Product Return (Cash)</button>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
              <input type="number" value={saleAmount} onChange={(e) => setSaleAmount(e.target.value)} placeholder="Amount (₹)" className="w-full px-4 py-3 text-3xl font-extrabold bg-slate-50 border border-slate-200 rounded-xl" />
              <input type="text" value={saleNote} onChange={(e) => setSaleNote(e.target.value)} placeholder="Product / Return note" className="w-full px-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
              {quickModeType === 'RETURN' ? (
                <button onClick={() => handleRecordQuickEntry('CASH')} className="w-full py-3 rounded-xl bg-rose-600 text-white font-bold text-sm">Record Cash Return (Deducts Cash-in-Hand)</button>
              ) : (
                <div className="grid grid-cols-4 gap-3">
                  <button onClick={() => handleRecordQuickEntry('CASH')} className="py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm">CASH</button>
                  <button onClick={() => handleRecordQuickEntry('UPI')} className="py-3 rounded-xl bg-sky-600 text-white font-bold text-sm">UPI</button>
                  <button onClick={() => handleRecordQuickEntry('CARD')} className="py-3 rounded-xl bg-indigo-600 text-white font-bold text-sm">CARD</button>
                  <button onClick={() => handleRecordQuickEntry('BANK')} className="py-3 rounded-xl bg-purple-600 text-white font-bold text-sm">BANK</button>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase text-slate-500">Today's Entries & Payment Receipts ({todayQuickList.length})</h2>
              {todayQuickList.map((s) => (
                <div key={s.id} className="bg-white p-3.5 rounded-xl border border-slate-200 flex justify-between items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`font-extrabold ${s.type === 'RETURN' ? 'text-rose-600' : 'text-slate-900'}`}>{s.type === 'RETURN' ? '-' : '+'}{formatINR(s.amount)}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100">{s.type === 'RETURN' ? 'CASH RETURN' : s.payment_mode}</span>
                      {s.type === 'CREDIT_RECEIPT' && <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">Payment Receipt</span>}
                    </div>
                    <p className="text-xs text-slate-600">{s.note}</p>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => setEditingSale({ ...s })} className="p-2 text-slate-500 hover:text-indigo-600"><Edit3 className="w-4 h-4" /></button>
                    <button onClick={() => handleDeleteSale(s.id)} className="p-2 text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: CREDIT ENTRY */}
        {activeTab === 'credit' && (
          <form onSubmit={handleRecordCredit} className="max-w-lg bg-white rounded-2xl p-6 border border-slate-200 space-y-3.5">
            <h2 className="text-base font-extrabold">Record Credit Purchase (Udhaar)</h2>
            <input type="text" value={creditName} onChange={(e) => { setCreditName(e.target.value); setSelectedCreditorId(null); }} placeholder="Buyer Name *" className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
            {matchingCreditors.length > 0 && !selectedCreditorId && (
              <div className="bg-indigo-50 p-2 rounded-xl space-y-1">
                {matchingCreditors.slice(0, 3).map((c) => (
                  <button key={c.id} type="button" onClick={() => { setSelectedCreditorId(c.id); setCreditName(c.name); setCreditPhone(c.phone); }} className="w-full text-left bg-white p-2 rounded-lg text-xs flex justify-between">
                    <span><strong>{c.name}</strong> ({c.phone})</span><span className="text-amber-700 font-bold">Due: {formatINR(c.total_due)}</span>
                  </button>
                ))}
              </div>
            )}
            <input type="tel" maxLength={10} value={creditPhone} onChange={(e) => setCreditPhone(e.target.value.replace(/\D/g, ''))} placeholder="10-Digit Mobile Number *" className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
            <input type="number" value={creditAmount} onChange={(e) => setCreditAmount(e.target.value)} placeholder="Credit Amount (₹) *" className="w-full px-3.5 py-3 text-2xl font-bold bg-slate-50 border border-slate-200 rounded-xl" />
            <input type="text" value={creditNote} onChange={(e) => setCreditNote(e.target.value)} placeholder="Garment / Bill Note" className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
            <button type="submit" className="w-full py-3 rounded-xl bg-amber-600 text-white font-bold text-sm">Save Credit & Update Ledger</button>
          </form>
        )}

        {/* TAB 4: CUSTOMER LEDGERS */}
        {activeTab === 'ledgers' && !activeCreditor && (
          <div className="max-w-3xl space-y-3">
            <div className="flex gap-2">
              <input type="text" value={ledgerSearch} onChange={(e) => setLedgerSearch(e.target.value)} placeholder="Search buyer name or phone..." className="flex-1 px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl" />
              <select value={ledgerSort} onChange={(e) => setLedgerSort(e.target.value)} className="px-3 py-2 text-xs font-bold bg-white border border-slate-200 rounded-xl">
                <option value="due_desc">Highest Due</option><option value="recent">Recent</option><option value="name">A - Z</option>
              </select>
            </div>
            {filteredCreditors.map((c) => (
              <button key={c.id} onClick={() => setActiveCreditorId(c.id)} className="w-full text-left bg-white p-4 rounded-2xl border border-slate-200 flex justify-between items-center">
                <div><p className="font-bold text-sm">{c.name}</p><p className="text-xs text-slate-500">{c.phone}</p></div>
                <div className="text-right"><span className={`font-extrabold ${c.total_due > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{formatINR(c.total_due)}</span></div>
              </button>
            ))}
          </div>
        )}

        {activeTab === 'ledgers' && activeCreditor && (
          <div className="max-w-3xl space-y-4">
            <button onClick={() => setActiveCreditorId(null)} className="text-xs font-bold text-indigo-600 flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> Back to Ledgers</button>
            <div className="bg-white p-5 rounded-2xl border border-slate-200 flex justify-between items-center">
              <div><h2 className="text-xl font-extrabold">{activeCreditor.name}</h2><p className="text-xs text-slate-500">{activeCreditor.phone}</p></div>
              <div className="flex items-center gap-3">
                <span className="text-2xl font-extrabold text-rose-600">{formatINR(activeCreditor.total_due)}</span>
                <button onClick={() => setShowPaymentModal(true)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Receive Payment</button>
              </div>
            </div>
            <div className="space-y-2">
              {activeCreditorEntries.map((e) => (
                <div key={e.id} className="bg-white p-3.5 rounded-xl border border-slate-200 flex justify-between text-xs">
                  <div><strong>{e.note}</strong><p className="text-slate-400">{formatDateTime(e.created_at)}</p></div>
                  <div className="text-right"><span className={`font-bold ${e.type === 'CREDIT_GIVEN' ? 'text-rose-600' : 'text-emerald-600'}`}>{e.type === 'CREDIT_GIVEN' ? '+' : '-'}{formatINR(e.amount)}</span><p className="text-slate-400">Bal: {formatINR(e.balance_after)}</p></div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: ANALYTICS DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="max-w-4xl space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200"><span className="text-xs text-slate-500">Net Cash-in-Hand</span><p className="text-2xl font-extrabold text-emerald-700">{formatINR(analytics.netCashInHandAllTime)}</p></div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200"><span className="text-xs text-slate-500">Total Credit Pending</span><p className="text-2xl font-extrabold text-rose-600">{formatINR(analytics.totalPendingCredit)}</p></div>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex justify-between items-center">
                <h2 className="text-sm font-extrabold">Day-Wise Sales Lookup</h2>
                <input type="date" max={todayKey} value={selectedDashboardDate} onChange={(e) => setSelectedDashboardDate(e.target.value)} className="px-3 py-1.5 text-xs font-bold bg-slate-100 border rounded-xl" />
              </div>
              <div className="bg-slate-900 text-white p-4 rounded-xl grid grid-cols-6 gap-2 text-xs">
                <div><span className="text-slate-400 block">Net Total</span><strong className="text-emerald-400">{formatINR(selectedDateDetails.netDayTotal)}</strong></div>
                <div><span className="text-slate-400 block">Cash</span><strong>{formatINR(selectedDateDetails.netCashInHand)}</strong></div>
                <div><span className="text-slate-400 block">UPI</span><strong>{formatINR(selectedDateDetails.upi)}</strong></div>
                <div><span className="text-slate-400 block">Card</span><strong>{formatINR(selectedDateDetails.card)}</strong></div>
                <div><span className="text-slate-400 block">Bank</span><strong>{formatINR(selectedDateDetails.bank)}</strong></div>
                <div><span className="text-slate-400 block">Credit</span><strong>{formatINR(selectedDateDetails.creditTotal)}</strong></div>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {selectedDateDetails.transactions.map((t) => (
                  <div key={t.id} className="p-2.5 bg-slate-50 rounded-xl flex justify-between text-xs">
                    <span><strong>{t.note}</strong> ({t.type === 'RETURN' ? 'CASH RETURN' : t.payment_mode})</span>
                    <span className="font-bold">{t.type === 'RETURN' ? '-' : ''}{formatINR(t.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODALS */}
      {editingSale && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEditedSale} className="bg-white w-full max-w-sm rounded-2xl p-5 space-y-3">
            <h3 className="text-base font-extrabold">Edit Entry</h3>
            <input type="number" value={editingSale.amount} onChange={(e) => setEditingSale({ ...editingSale, amount: e.target.value })} className="w-full px-3 py-2 text-xl font-bold bg-slate-50 border rounded-xl" />
            {editingSale.type !== 'RETURN' && (
              <div className="grid grid-cols-4 gap-1.5">
                {PAYMENT_MODES.map((m) => <button key={m} type="button" onClick={() => setEditingSale({ ...editingSale, payment_mode: m })} className={`py-2 rounded-lg text-xs font-bold border ${editingSale.payment_mode === m ? 'bg-slate-900 text-white' : 'bg-slate-50'}`}>{m}</button>)}
              </div>
            )}
            <input type="text" value={editingSale.note} onChange={(e) => setEditingSale({ ...editingSale, note: e.target.value })} className="w-full px-3 py-2 text-sm bg-slate-50 border rounded-xl" />
            <div className="flex gap-2"><button type="button" onClick={() => setEditingSale(null)} className="flex-1 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button><button type="submit" className="flex-1 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold">Save</button></div>
          </form>
        </div>
      )}

      {showPaymentModal && activeCreditor && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleRecordRepayment} className="bg-white w-full max-w-sm rounded-2xl p-5 space-y-3">
            <h3 className="text-base font-extrabold">Receive Credit Payment — {activeCreditor.name}</h3>
            <input type="number" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} placeholder="Amount Received (₹)" className="w-full px-3 py-2.5 text-2xl font-bold bg-slate-50 border rounded-xl" autoFocus />
            <div className="grid grid-cols-4 gap-1.5">
              {PAYMENT_MODES.map((m) => <button key={m} type="button" onClick={() => setPaymentMode(m)} className={`py-2 rounded-lg text-xs font-bold border ${paymentMode === m ? 'bg-emerald-600 text-white' : 'bg-slate-50'}`}>{m}</button>)}
            </div>
            <input type="text" value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} placeholder="Optional note" className="w-full px-3 py-2 text-sm bg-slate-50 border rounded-xl" />
            <div className="flex gap-2"><button type="button" onClick={() => setShowPaymentModal(false)} className="flex-1 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button><button type="submit" className="flex-1 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold">Save {paymentMode}</button></div>
          </form>
        </div>
      )}

      {showBackupModal && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-5 space-y-3">
            <div className="flex justify-between items-center"><h3 className="text-base font-extrabold">C:\ Drive Real-Time Backup & Exports</h3><button onClick={() => setShowBackupModal(false)} className="text-xs font-bold text-slate-500">Close</button></div>
            <p className="text-xs bg-emerald-50 text-emerald-900 p-3 rounded-xl border border-emerald-200">Every bill, sale, credit entry, and customer contact is automatically saved in real time inside <strong>C:\ChunariEthnicStore\</strong>.</p>
            <button onClick={() => saveExport(`Chunari_Customer_Contacts_${getLocalDateKey()}.csv`, [['Customer Name','Phone Number','Date Added'], ...billCustomers.map((c) => [`"${c.name}"`, c.phone, formatDateShort(c.added_at)])].map((r) => r.join(',')).join('\n'), 'text/csv')} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold">Export Customer Contacts (.CSV)</button>
            <button onClick={() => saveExport(`Chunari_Backup_${getLocalDateKey()}.json`, JSON.stringify({ storeProfile, fyBillState, sales, creditors, ledgerEntries, billCustomers }, null, 2), 'application/json')} className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">Save Snapshot Backup (.JSON)</button>
            <label className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 text-xs font-bold flex items-center justify-center cursor-pointer">Restore from Backup (.JSON)<input type="file" accept=".json" onChange={handleImportJSON} className="hidden" /></label>
          </div>
        </div>
      )}
    </div>
  );
}
