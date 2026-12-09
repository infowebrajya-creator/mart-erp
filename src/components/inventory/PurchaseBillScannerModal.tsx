import React, { useState, useRef, useEffect } from 'react';
import { 
  Camera, Upload, Sparkles, CheckCircle2, AlertTriangle, 
  X, RefreshCw, Key, Image as ImageIcon, Trash2, Plus, 
  Package, Check, FileText, ChevronRight, Eye,
  RotateCw, ZoomIn, ZoomOut, ShieldAlert, ExternalLink, Copy
} from 'lucide-react';
import { useProductStore } from '../../store/useProductStore';
import { usePurchaseStore } from '../../store/usePurchaseStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { matchCatalogItem } from '../../lib/catalogMatcher';
import { 
  preprocessImage, extractBillWithGemini, extractBillWithOpenAI, rotateImageDataUrl,
  BillDeclinedError, DEMO_PURCHASE_BILLS,
  CHATGPT_BILL_PROMPT, parseChatGptBillOutput,
  type ExtractedBill, type ExtractedBillItem, type BillDocumentType
} from '../../lib/billExtractor';
import type { PurchaseInvoiceItem, UnitType, GstRate } from '../../types';
import { formatCurrency } from '../../utils/formatters';

interface PurchaseBillScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

type ScanStep = 'CAPTURE' | 'PROCESSING' | 'DECLINED' | 'REVIEW' | 'SUCCESS';

interface ReviewItemState extends PurchaseInvoiceItem {
  confidence: number;
  matchReason: string;
  previousRate?: number;
  percentChange?: number;
  mathMismatch?: boolean;
  caseQty?: number;
}

export const PurchaseBillScannerModal: React.FC<PurchaseBillScannerModalProps> = ({
  isOpen,
  onClose,
  onToast
}) => {
  const { products } = useProductStore();
  const {
    inwardPurchaseInvoice,
    geminiApiKey,
    openaiApiKey,
    aiProvider,
    setGeminiApiKey,
    setOpenaiApiKey,
    setAiProvider,
  } = usePurchaseStore();
  const { billingSettings, saveBillingSettings } = useSettingsStore();

  const [step, setStep] = useState<ScanStep>('CAPTURE');
  const [processingStatus, setProcessingStatus] = useState<string>('Preparing image...');
  const [capturedImage, setCapturedImage] = useState<string | null>(null);

  // Review State
  const [supplierData, setSupplierData] = useState({
    name: '',
    mobile: '',
    gstin: '',
    address: '',
    invoiceNumber: '',
    invoiceDate: new Date().toISOString().slice(0, 10)
  });
  const [reviewItems, setReviewItems] = useState<ReviewItemState[]>([]);
  const [inwardResult, setInwardResult] = useState<{
    invoiceId: string;
    updatedCount: number;
    createdCount: number;
    totalStockAdded: number;
  } | null>(null);
  const [isGstEnabled, setIsGstEnabled] = useState<boolean>(true);
  const [declineInfo, setDeclineInfo] = useState<{
    reasons: string[];
    stage: 'client' | 'ai';
    suggestedRotation?: 0 | 90 | 180 | 270;
  } | null>(null);
  const [extractedDocumentType, setExtractedDocumentType] = useState<BillDocumentType | null>(null);
  const [printedGrandTotal, setPrintedGrandTotal] = useState<number | null>(null);
  const [billAdjustments, setBillAdjustments] = useState<number>(0);
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [isRotatingPreview, setIsRotatingPreview] = useState<boolean>(false);

  // ChatGPT Project Bridge State
  const [isChatGptPanelOpen, setIsChatGptPanelOpen] = useState<boolean>(false);
  const [chatGptUrl, setChatGptUrl] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('webrajya_chatgpt_project_url') || 'https://chatgpt.com/';
    }
    return 'https://chatgpt.com/';
  });
  const [chatGptPasteText, setChatGptPasteText] = useState<string>('');
  const [chatGptError, setChatGptError] = useState<string | null>(null);
  const [promptCopied, setPromptCopied] = useState<boolean>(false);

  // Key configuration toggle
  const [isConfiguringKey, setIsConfiguringKey] = useState(false);
  const [keyInput, setKeyInput] = useState(geminiApiKey || '');
  const [openaiKeyInput, setOpenaiKeyInput] = useState(openaiApiKey || '');
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (geminiApiKey) setKeyInput(geminiApiKey);
  }, [geminiApiKey]);

  useEffect(() => {
    if (openaiApiKey) setOpenaiKeyInput(openaiApiKey);
  }, [openaiApiKey]);

  useEffect(() => {
    if (isOpen) {
      void useSettingsStore.getState().loadSettings();
    }
  }, [isOpen]);

  // Camera stream refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Attach MediaStream once <video> mounts into the DOM
  useEffect(() => {
    if (!isCameraActive || !streamRef.current || !videoRef.current) return;
    const video = videoRef.current;
    video.playsInline = true;
    video.muted = true;
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    video.setAttribute('muted', 'true');
    video.setAttribute('autoplay', 'true');
    video.srcObject = streamRef.current;
    video.play().catch((playErr) => {
      console.warn('[Camera] play() catch:', playErr);
    });
  }, [isCameraActive]);

  // Stop camera when modal closes or step changes
  useEffect(() => {
    if (!isOpen || step !== 'CAPTURE') {
      stopCamera();
    }
  }, [isOpen, step]);

  const startCamera = async () => {
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera viewfinder is not supported on this browser. Please use "Upload Photo / PDF" or "Phone Camera".');
      setIsCameraActive(false);
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false
        });
      }
      streamRef.current = stream;
      setIsCameraActive(true);
    } catch (err: any) {
      console.warn('Camera access not available:', err);
      setCameraError('Camera access denied or unavailable. Please allow camera permission or use "Upload Photo / PDF".');
      setIsCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  };

  const handleCaptureFromCamera = async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    stopCamera();
    processCapturedImage(dataUrl);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) processCapturedImage(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleSelectDemoBill = (demoId: string) => {
    const demo = DEMO_PURCHASE_BILLS.find(d => d.id === demoId);
    if (!demo) return;

    setCapturedImage(null);
    setStep('PROCESSING');
    setProcessingStatus('Simulating AI bill extraction from wholesale distributor invoice...');

    setTimeout(() => {
      loadExtractedBillIntoReview(demo.bill);
    }, 900);
  };

  const processCapturedImage = async (dataUrl: string, options?: { skipQualityGate?: boolean }) => {
    setCapturedImage(dataUrl);
    setDeclineInfo(null);
    setUploadError(null);
    setPreviewZoom(1);
    setStep('PROCESSING');
    setProcessingStatus('Checking image clarity & enhancing resolution...');

    try {
      const preprocessed = await preprocessImage(dataUrl, 2400);

      if (!options?.skipQualityGate && !preprocessed.quality.isAcceptable) {
        setDeclineInfo({
          reasons: preprocessed.quality.reasons,
          stage: 'client'
        });
        setStep('DECLINED');
        return;
      }

      const useOpenAi =
        (aiProvider === 'openai' && openaiApiKey.trim().length > 0) ||
        (!geminiApiKey.trim() && openaiApiKey.trim().length > 0);

      if (useOpenAi) {
        setProcessingStatus('Extracting bill items using ChatGPT (OpenAI) Vision AI...');
        const extracted = await extractBillWithOpenAI(
          preprocessed.base64,
          preprocessed.mimeType,
          openaiApiKey.trim(),
          { skipQualityGate: options?.skipQualityGate }
        );
        setCapturedImage(preprocessed.dataUrl);
        loadExtractedBillIntoReview(extracted);
      } else if (geminiApiKey.trim()) {
        setProcessingStatus('Detecting bill format, reading line items & verifying totals...');
        const extracted = await extractBillWithGemini(
          preprocessed.base64,
          preprocessed.mimeType,
          geminiApiKey.trim(),
          { skipQualityGate: options?.skipQualityGate }
        );

        let displayImage = preprocessed.dataUrl;
        if (extracted.suggestedRotation) {
          try {
            displayImage = await rotateImageDataUrl(preprocessed.dataUrl, extracted.suggestedRotation);
            setCapturedImage(displayImage);
          } catch {
            // Keep original orientation if rotation fails
          }
        } else {
          setCapturedImage(displayImage);
        }

        loadExtractedBillIntoReview(extracted);
      } else {
        const msg = 'No AI API Key configured. Please paste your Google Gemini API key or ChatGPT (OpenAI) API key below to scan uploaded bills.';
        setUploadError(msg);
        setIsConfiguringKey(true);
        onToast('info', 'AI API Key Required', msg);
        setStep('CAPTURE');
      }
    } catch (err: any) {
      if (err instanceof BillDeclinedError) {
        setDeclineInfo({
          reasons: err.reasons,
          stage: err.stage,
          suggestedRotation: err.suggestedRotation
        });
        setStep('DECLINED');
        return;
      }
      console.error('Extraction error:', err);
      const errMsg = err?.message || 'Could not parse bill';
      setUploadError(errMsg);
      onToast('error', 'AI Extraction Error', errMsg);
      setStep('CAPTURE');
    }
  };

  const handleRotatePreview = async () => {
    if (!capturedImage || isRotatingPreview) return;
    setIsRotatingPreview(true);
    try {
      const rotated = await rotateImageDataUrl(capturedImage, 90);
      setCapturedImage(rotated);
    } catch (err) {
      console.warn('Preview rotation failed:', err);
    } finally {
      setIsRotatingPreview(false);
    }
  };

  const loadExtractedBillIntoReview = (bill: ExtractedBill) => {
    setExtractedDocumentType(bill.documentType || 'TAX_INVOICE');
    setIsGstEnabled(bill.hasGst !== false);
    setPrintedGrandTotal(typeof bill.totals?.grandTotal === 'number' ? bill.totals.grandTotal : null);
    setBillAdjustments(Number(bill.totals?.adjustments || 0));

    setSupplierData({
      name: bill.supplier.name,
      mobile: bill.supplier.mobile || '',
      gstin: bill.supplier.gstin || '',
      address: bill.supplier.address || '',
      invoiceNumber: bill.supplier.invoiceNumber,
      invoiceDate: bill.supplier.invoiceDate
    });

    // Run each item through the Smart Catalog Matcher
    const mappedItems: ReviewItemState[] = bill.items.map((it, idx) => {
      const match = matchCatalogItem(
        {
          rawName: it.rawName,
          barcode: it.barcode,
          sku: it.sku,
          hsnCode: it.hsnCode,
          purchaseRate: it.purchaseRate,
          mrp: it.mrp
        },
        products
      );

      return {
        id: `rev_${idx}_${Date.now()}`,
        productId: match.matchedProduct ? match.matchedProduct.id : undefined,
        rawName: it.rawName,
        matchedProductName: match.matchedProduct ? match.matchedProduct.name : it.rawName,
        hsnCode: it.hsnCode || match.matchedProduct?.hsnCode || (bill.hasGst === false ? '' : '4820'),
        qty: it.quantity,
        caseQty: it.caseQty,
        freeQty: it.freeQuantity || 0,
        unit: it.unit || match.matchedProduct?.unit || 'Pcs',
        purchaseRate: it.purchaseRate,
        mrp: it.mrp || match.matchedProduct?.mrp || Math.round(it.purchaseRate * 1.35),
        saleRate: match.matchedProduct?.saleRate || it.mrp,
        discountPct: it.discountPct || 0,
        gstRate: bill.hasGst === false ? 0 : it.gstRate,
        totalAmount: it.totalAmount,
        isNewProduct: match.isNewProduct,
        confidence: Math.round(match.confidence * 100),
        matchReason: match.matchReason,
        previousRate: match.rateDifference?.previousRate,
        percentChange: match.rateDifference?.percentChange,
        mathMismatch: it.mathMismatch
      };
    });

    setReviewItems(mappedItems);
    setStep('REVIEW');
  };

  const handleUpdateItem = (index: number, updates: Partial<ReviewItemState>) => {
    setReviewItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], ...updates };
      return copy;
    });
  };

  const handleToggleNewProduct = (index: number) => {
    setReviewItems(prev => {
      const copy = [...prev];
      const current = copy[index];
      const toggled = !current.isNewProduct;
      copy[index] = {
        ...current,
        isNewProduct: toggled,
        productId: toggled ? undefined : current.productId
      };
      return copy;
    });
  };

  const handleDeleteItem = (index: number) => {
    setReviewItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleAddItem = () => {
    const newItem: ReviewItemState = {
      id: `rev_man_${Date.now()}`,
      rawName: 'Manual Entry Item',
      matchedProductName: 'Manual Entry Item',
      hsnCode: '4820',
      qty: 10,
      freeQty: 0,
      unit: 'Pcs',
      purchaseRate: 50,
      mrp: 75,
      saleRate: 70,
      gstRate: 12,
      totalAmount: 500,
      isNewProduct: true,
      confidence: 100,
      matchReason: 'manual'
    };
    setReviewItems(prev => [...prev, newItem]);
  };

  const handleConfirmInward = async () => {
    if (!supplierData.name.trim()) {
      onToast('error', 'Supplier Name Required', 'Please enter distributor or supplier business name.');
      return;
    }
    if (!supplierData.invoiceNumber.trim()) {
      onToast('error', 'Bill Number Required', 'Please enter the purchase invoice / bill number.');
      return;
    }
    if (reviewItems.length === 0) {
      onToast('error', 'No Items to Inward', 'Bill contains zero items.');
      return;
    }

    try {
      setProcessingStatus('Executing atomic stock inwarding & updating balances...');
      setStep('PROCESSING');

      const itemsToInward = reviewItems.map(item => ({
        ...item,
        gstRate: isGstEnabled ? item.gstRate : (0 as GstRate)
      }));

      const result = await inwardPurchaseInvoice({
        supplier: supplierData,
        items: itemsToInward
      });

      setInwardResult(result);
      setStep('SUCCESS');
    } catch (err: any) {
      console.error('Inwarding error:', err);
      onToast('error', 'Inwarding Failed', err?.message || 'Could not inward stock.');
      setStep('REVIEW');
    }
  };

  const handleSaveApiKey = async () => {
    setGeminiApiKey(keyInput);
    setOpenaiApiKey(openaiKeyInput);
    try {
      await saveBillingSettings({
        ...billingSettings,
        geminiApiKey: keyInput.trim(),
        openaiApiKey: openaiKeyInput.trim(),
        aiProvider,
      });
      setUploadError(null);
      setIsConfiguringKey(false);
      onToast(
        'success',
        'AI API Key Saved',
        `Active provider: ${aiProvider === 'openai' ? 'ChatGPT (OpenAI)' : 'Google Gemini'}. Saved directly to Supabase.`
      );
    } catch (err: any) {
      onToast('error', 'Supabase Save Failed', err?.message || 'Could not save AI key to Supabase.');
    }
  };

  const handleOpenChatGpt = async () => {
    const targetUrl = chatGptUrl.trim() || 'https://chatgpt.com/';
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('webrajya_chatgpt_project_url', targetUrl);
      } catch (_) {}
    }
    try {
      await navigator.clipboard.writeText(CHATGPT_BILL_PROMPT);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 3000);
      onToast('success', 'Prompt Copied', 'Paste (Ctrl/Cmd+V) in ChatGPT, upload bill photo(s), then paste SQL below.');
    } catch {
      onToast('info', 'ChatGPT Opened', 'Copy the prompt and upload your bill photo(s) in ChatGPT.');
    }
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  const handleLoadChatGptOutput = () => {
    setChatGptError(null);
    try {
      const extracted = parseChatGptBillOutput(chatGptPasteText);
      setCapturedImage(null);
      loadExtractedBillIntoReview(extracted);
      onToast('success', 'Bill Loaded from ChatGPT', `Parsed ${extracted.items.length} item(s). Review & click Confirm to save to Supabase.`);
    } catch (err: any) {
      setChatGptError(err?.message || 'Could not parse ChatGPT output.');
    }
  };

  const handleReset = () => {
    stopCamera();
    setStep('CAPTURE');
    setCapturedImage(null);
    setDeclineInfo(null);
    setExtractedDocumentType(null);
    setPrintedGrandTotal(null);
    setBillAdjustments(0);
    setPreviewZoom(1);
    setReviewItems([]);
    setInwardResult(null);
    setIsGstEnabled(true);
  };

  // Calculations for review screen
  const totalInwardQty = reviewItems.reduce((acc, it) => acc + Number(it.qty || 0) + Number(it.freeQty || 0), 0);
  const totalSubtotal = reviewItems.reduce((acc, it) => acc + (Number(it.qty || 0) * Number(it.purchaseRate || 0)), 0);
  const totalTax = isGstEnabled
    ? reviewItems.reduce((acc, it) => acc + (Number(it.qty || 0) * Number(it.purchaseRate || 0) * (Number(it.gstRate || 0) / 100)), 0)
    : 0;
  const totalGrand = Math.round((totalSubtotal + totalTax + billAdjustments) * 100) / 100;
  const reconciliationDiff = printedGrandTotal !== null ? Math.round((totalGrand - printedGrandTotal) * 100) / 100 : null;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs font-sans text-[#172B4D] animate-in fade-in duration-200">
      <div className={`bg-white rounded-2xl w-full ${step === 'REVIEW' && capturedImage ? 'max-w-6xl' : 'max-w-4xl'} max-h-[92vh] flex flex-col shadow-2xl overflow-hidden border border-[#D8E1EC] transition-all`}>
        {/* Header Bar */}
        <div className="p-3 sm:p-4 bg-[#F5F9FF] border-b border-[#D8E1EC] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-[#2563EB] text-white rounded-xl shadow-xs shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-[#172B4D] flex items-center gap-1.5 flex-wrap">
                <span className="truncate">AI Purchase Bill Scanner</span>
                <span className="text-[10px] bg-[#DBEAFE] text-[#1E40AF] px-2 py-0.5 rounded-full font-bold whitespace-nowrap">
                  Vision AI
                </span>
              </h2>
              <p className="text-[11px] text-[#64748B] truncate">
                {step === 'CAPTURE' && 'Scan supplier invoice photo to extract & inward stock'}
                {step === 'PROCESSING' && 'Analyzing bill structure, reading line items & matching catalog'}
                {step === 'DECLINED' && 'Image quality check failed — please retake or upload a clearer photo'}
                {step === 'REVIEW' && 'Review extracted supplier bill & verify catalog stock updates'}
                {step === 'SUCCESS' && 'Purchase bill inwarded and inventory updated'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {step === 'CAPTURE' && (
              <button
                type="button"
                onClick={() => setIsConfiguringKey(!isConfiguringKey)}
                className="p-1.5 text-[#64748B] hover:text-[#2563EB] hover:bg-white rounded-lg border border-transparent hover:border-[#D8E1EC] transition-colors cursor-pointer"
                title="Configure Gemini API Key"
              >
                <Key className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => { stopCamera(); onClose(); }}
              className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-white rounded-lg border border-transparent hover:border-[#D8E1EC] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* API Key Drawer */}
        {isConfiguringKey && step === 'CAPTURE' && (
          <div className="p-3 bg-[#FEF3C7] border-b border-[#FDE68A] space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#92400E] flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5" /> AI Vision API Configuration
              </div>
              <div className="flex flex-wrap bg-white border border-[#F59E0B]/40 rounded-lg p-0.5 gap-1 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setAiProvider('gemini')}
                  className={`flex-1 sm:flex-initial px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer text-center whitespace-nowrap ${
                    aiProvider === 'gemini' ? 'bg-[#2563EB] text-white' : 'text-[#78350F]'
                  }`}
                >
                  Gemini (Photo & PDF)
                </button>
                <button
                  type="button"
                  onClick={() => setAiProvider('openai')}
                  className={`flex-1 sm:flex-initial px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer text-center whitespace-nowrap ${
                    aiProvider === 'openai' ? 'bg-[#10A37F] text-white' : 'text-[#78350F]'
                  }`}
                >
                  ChatGPT / OpenAI
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">
                  Google Gemini API Key (<a href="https://aistudio.google.com/app/api-keys" target="_blank" rel="noopener noreferrer" className="underline">Free Key</a>)
                </label>
                <input
                  type="password"
                  placeholder="AIzaSy..."
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">
                  OpenAI / ChatGPT API Key (<a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer" className="underline">API Keys</a>)
                </label>
                <input
                  type="password"
                  placeholder="sk-..."
                  value={openaiKeyInput}
                  onChange={(e) => setOpenaiKeyInput(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono focus:outline-none focus:border-[#10A37F]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={handleSaveApiKey}
                className="px-3 py-1.5 bg-[#2563EB] text-white rounded-lg font-bold text-xs shadow-xs cursor-pointer hover:bg-[#1D4ED8]"
              >
                Save Settings
              </button>
              <button
                type="button"
                onClick={() => setIsConfiguringKey(false)}
                className="px-2 py-1.5 bg-white text-[#64748B] rounded-lg font-semibold text-xs border border-[#D8E1EC] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Content Step Viewport */}
        <div className="flex-1 overflow-y-auto min-h-0 p-3 sm:p-5">
          {uploadError && step === 'CAPTURE' && (
            <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-xl flex items-start justify-between gap-2 text-xs text-red-800">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold">Upload / Extraction Failed</div>
                  <div className="text-[11px] mt-0.5 break-words">{uploadError}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUploadError(null)}
                className="p-1 text-red-500 hover:text-red-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {/* STEP 1: CAPTURE */}
          {step === 'CAPTURE' && (
            <div className="space-y-4">
              {/* Camera Viewfinder or Prompt */}
              {isCameraActive ? (
                <div className="relative bg-black rounded-2xl overflow-hidden aspect-4/3 max-h-[380px] flex items-center justify-center">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  {/* Visual Alignment Bounding Guide */}
                  <div className="absolute inset-4 sm:inset-8 border-2 border-dashed border-[#2563EB]/80 rounded-xl pointer-events-none flex flex-col justify-between p-2">
                    <span className="text-[10px] bg-black/60 text-white px-2 py-0.5 rounded self-start font-mono">
                      Align bill edges within frame
                    </span>
                    <span className="text-[10px] bg-black/60 text-white px-2 py-0.5 rounded self-end font-mono">
                      Ensure good lighting
                    </span>
                  </div>

                  {/* Camera Controls Overlay */}
                  <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={handleCaptureFromCamera}
                      className="px-5 py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold rounded-full shadow-lg flex items-center gap-2 cursor-pointer active:scale-95 transition-transform text-xs"
                    >
                      <Camera className="w-4 h-4" /> Snap Photo
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="px-4 py-2.5 bg-black/70 hover:bg-black text-white font-semibold rounded-full text-xs cursor-pointer"
                    >
                      Cancel Camera
                    </button>
                  </div>
                </div>
              ) : (
                <div className="border-2 border-dashed border-[#CBD5E1] rounded-2xl p-6 sm:p-8 text-center bg-[#F8FAFC] space-y-4">
                  <div className="w-14 h-14 bg-[#DBEAFE] text-[#2563EB] rounded-2xl flex items-center justify-center mx-auto shadow-xs">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-[#172B4D]">
                      Scan Physical Purchase Bill
                    </h3>
                    <p className="text-xs text-[#64748B] max-w-md mx-auto mt-1">
                      Take a photo of wholesale bills, Tally/Marg printouts, or tax invoices. AI extracts items and updates stock immediately.
                    </p>
                  </div>

                  {cameraError && (
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 text-left flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <span>{cameraError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={startCamera}
                      className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                    >
                      <Camera className="w-4 h-4" /> Open Camera Viewfinder
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 bg-white hover:bg-[#F1F5F9] text-[#172B4D] border border-[#D8E1EC] text-xs font-bold rounded-xl shadow-xs flex items-center gap-2 cursor-pointer transition-all"
                    >
                      <Upload className="w-4 h-4 text-[#64748B]" /> Upload Photo / PDF
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsChatGptPanelOpen((prev) => !prev)}
                      className={`px-4 py-2 text-xs font-bold rounded-xl shadow-xs flex items-center gap-2 cursor-pointer transition-all border ${
                        isChatGptPanelOpen
                          ? 'bg-[#10A37F] text-white border-[#0D8A6B]'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200'
                      }`}
                    >
                      <ExternalLink className="w-4 h-4" /> Scan via ChatGPT
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <input
                      ref={nativeCameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </div>
                  {cameraError && (
                    <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 font-semibold flex flex-wrap items-center justify-center gap-2">
                      <span>{cameraError}</span>
                      <button
                        type="button"
                        onClick={() => nativeCameraInputRef.current?.click()}
                        className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                      >
                        Use Phone Camera
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* ChatGPT Project Bridge Panel */}
              {isChatGptPanelOpen && !isCameraActive && (
                <div className="p-4 bg-[#F0FDF4] border border-emerald-200 rounded-2xl space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-extrabold text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                        <ExternalLink className="w-3.5 h-3.5 text-[#10A37F]" /> ChatGPT Bill-to-App Bridge
                      </h4>
                      <p className="text-[11px] text-emerald-800 mt-0.5">
                        1. Click <strong>Copy Prompt &amp; Open ChatGPT</strong> → 2. Paste &amp; upload bill photo(s) → 3. Paste ChatGPT’s SQL below to save to Supabase.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenChatGpt}
                      className="px-3.5 py-2 bg-[#10A37F] hover:bg-[#0D8A6B] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
                    >
                      {promptCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {promptCopied ? 'Prompt Copied! Opening...' : 'Copy Prompt & Open ChatGPT'}
                    </button>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-emerald-900 uppercase mb-1">
                      Your ChatGPT / Project Link (Optional)
                    </label>
                    <input
                      type="url"
                      value={chatGptUrl}
                      onChange={(e) => setChatGptUrl(e.target.value)}
                      placeholder="https://chatgpt.com/ or your ChatGPT Project URL"
                      className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#10A37F]"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-emerald-900 uppercase mb-1">
                      Paste SQL (or JSON) Output from ChatGPT
                    </label>
                    <textarea
                      rows={4}
                      value={chatGptPasteText}
                      onChange={(e) => {
                        setChatGptPasteText(e.target.value);
                        setChatGptError(null);
                      }}
                      placeholder="Paste the DO $$ ... END $$; SQL block from ChatGPT here..."
                      className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#10A37F]"
                    />
                  </div>

                  {chatGptError && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                      <span>{chatGptError}</span>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleLoadChatGptOutput}
                      disabled={!chatGptPasteText.trim()}
                      className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <ChevronRight className="w-4 h-4" /> Load &amp; Preview Bill
                    </button>
                  </div>
                </div>
              )}

              {/* Instant 1-Tap Demo Bills Section */}
              {DEMO_PURCHASE_BILLS.length > 0 && (
                <div className="p-4 bg-[#F5F9FF] border border-[#D8E1EC] rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-extrabold text-[#172B4D] uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#2563EB]" /> Instant 1-Tap Demo Bills (Test Without Camera)
                    </div>
                    <span className="text-[10px] text-[#64748B] font-medium hidden sm:inline">
                      Simulate real wholesale distributor invoices
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {DEMO_PURCHASE_BILLS.map((demo) => (
                      <div
                        key={demo.id}
                        onClick={() => handleSelectDemoBill(demo.id)}
                        className="p-3 bg-white border border-[#D8E1EC] hover:border-[#2563EB] hover:shadow-md rounded-xl cursor-pointer transition-all group flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-[#172B4D] group-hover:text-[#2563EB] transition-colors">
                              {demo.name}
                            </span>
                            <span className="text-[10px] font-mono font-bold text-[#15803D] bg-green-50 px-1.5 py-0.5 rounded border border-green-200">
                              {formatCurrency(demo.bill.totals.grandTotal)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#64748B] mt-1 line-clamp-2">
                            {demo.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-2 mt-2 border-t border-gray-100 text-[10px] text-[#64748B]">
                          <span>{demo.bill.items.length} Line Items</span>
                          <span className="text-[#2563EB] font-bold flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                            Test Scan <ChevronRight className="w-3 h-3" />
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: PROCESSING ANIMATION */}
          {step === 'PROCESSING' && (
            <div className="py-12 sm:py-16 flex flex-col items-center justify-center text-center space-y-4">
              <div className="relative">
                <div className="w-16 h-16 border-4 border-[#DBEAFE] border-t-[#2563EB] rounded-full animate-spin mx-auto" />
                <Sparkles className="w-6 h-6 text-[#2563EB] absolute inset-0 m-auto animate-pulse" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#172B4D]">
                  Processing Bill with Vision AI
                </h3>
                <p className="text-xs text-[#2563EB] font-mono mt-1 animate-pulse">
                  {processingStatus}
                </p>
              </div>
              <p className="text-[11px] text-[#64748B] max-w-sm mx-auto">
                Extracting supplier details, item quantities, free scheme units, purchase rates, and matching to your shop catalog...
              </p>
            </div>
          )}

          {/* STEP 2.5: IMAGE QUALITY DECLINED SCREEN */}
          {step === 'DECLINED' && declineInfo && (
            <div className="py-6 sm:py-8 max-w-xl mx-auto space-y-5">
              <div className="p-5 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-3">
                <div className="w-14 h-14 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
                  <ShieldAlert className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-base font-black text-rose-900">
                    Scan Declined — Bill Image Not Clear
                  </h3>
                  <p className="text-xs text-rose-700 mt-1">
                    {declineInfo.stage === 'client'
                      ? 'Our pre-scan quality check detected issues that would cause inaccurate numbers:'
                      : 'Vision AI could not reliably read all bill columns:'}
                  </p>
                </div>

                <ul className="text-left text-xs text-rose-800 bg-white/80 border border-rose-200 rounded-xl p-3 space-y-1.5">
                  {declineInfo.reasons.map((reason, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>

                {capturedImage && (
                  <div className="pt-2">
                    <img
                      src={capturedImage}
                      alt="Declined bill preview"
                      className="max-h-48 mx-auto rounded-lg border border-rose-200 object-contain bg-white"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="px-4 py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                  >
                    <Camera className="w-4 h-4" /> Retake / Upload Clearer Bill
                  </button>
                  {capturedImage && (
                    <button
                      type="button"
                      onClick={() => processCapturedImage(capturedImage, { skipQualityGate: true })}
                      className="px-4 py-2.5 bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                    >
                      Force Scan Anyway
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: POKA-YOKE REVIEW SCREEN (SPLIT-SCREEN WITH IMAGE PREVIEW) */}
          {step === 'REVIEW' && (
            <div className={`grid grid-cols-1 ${capturedImage ? 'lg:grid-cols-12' : ''} gap-4`}>
              {/* Left Pane: Zoomable & Rotatable Bill Preview */}
              {capturedImage && (
                <div className="lg:col-span-5 flex flex-col bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl overflow-hidden max-h-[68vh] lg:sticky lg:top-0">
                  <div className="px-3 py-2 bg-white border-b border-[#D8E1EC] flex items-center justify-between gap-2 shrink-0">
                    <span className="text-[11px] font-extrabold text-[#172B4D] uppercase tracking-wider flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-[#2563EB]" /> Original Bill
                    </span>
                    {!capturedImage.startsWith('data:application/pdf') && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleRotatePreview}
                          disabled={isRotatingPreview}
                          className="px-2 py-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#172B4D] rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Rotate 90° clockwise"
                        >
                          <RotateCw className={`w-3 h-3 ${isRotatingPreview ? 'animate-spin' : ''}`} /> Rotate
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewZoom(z => Math.max(1, Number((z - 0.5).toFixed(1))))}
                          disabled={previewZoom <= 1}
                          className="p-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] disabled:opacity-40 text-[#172B4D] rounded cursor-pointer"
                          title="Zoom Out"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-[10px] font-mono font-bold px-1 text-[#64748B]">{previewZoom}x</span>
                        <button
                          type="button"
                          onClick={() => setPreviewZoom(z => Math.min(3, Number((z + 0.5).toFixed(1))))}
                          disabled={previewZoom >= 3}
                          className="p-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] disabled:opacity-40 text-[#172B4D] rounded cursor-pointer"
                          title="Zoom In"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex-1 overflow-auto p-2 bg-[#0F172A]/5 flex items-start justify-center">
                    {capturedImage.startsWith('data:application/pdf') ? (
                      <iframe
                        src={capturedImage}
                        title="Scanned PDF bill"
                        className="w-full h-[56vh] rounded-lg border border-[#D8E1EC] bg-white"
                      />
                    ) : capturedImage.startsWith('data:image/heic') || capturedImage.startsWith('data:image/heif') ? (
                      <div className="p-6 text-center text-xs text-[#64748B] space-y-2 my-auto">
                        <FileText className="w-10 h-10 text-[#2563EB] mx-auto" />
                        <div className="font-bold text-[#172B4D]">HEIC Mobile Photo Scanned</div>
                        <p className="text-[11px]">Browser cannot preview HEIC images, but all bill items were extracted on the right.</p>
                      </div>
                    ) : (
                      <img
                        src={capturedImage}
                        alt="Scanned purchase bill"
                        style={{ width: `${previewZoom * 100}%` }}
                        className="max-w-none rounded-lg shadow-xs object-contain transition-all duration-150"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Right Pane: Supplier Details & Editable Extracted Table */}
              <div className={`${capturedImage ? 'lg:col-span-7' : ''} space-y-4`}>
              {/* Supplier & Bill Info Card */}
              <div className="p-3 sm:p-4 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl">
                <div className="text-xs font-extrabold text-[#172B4D] uppercase tracking-wider mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span>Distributor / Supplier Details</span>
                    {extractedDocumentType && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        extractedDocumentType === 'DELIVERY_CHALLAN'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-[#DBEAFE] text-[#1E40AF]'
                      }`}>
                        {extractedDocumentType.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-[#2563EB] font-mono">Editable</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">Supplier Name *</label>
                    <input
                      type="text"
                      value={supplierData.name}
                      onChange={(e) => setSupplierData({ ...supplierData, name: e.target.value.toUpperCase() })}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-bold text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">Invoice / Bill # *</label>
                    <input
                      type="text"
                      value={supplierData.invoiceNumber}
                      onChange={(e) => setSupplierData({ ...supplierData, invoiceNumber: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono font-bold text-[#2563EB] focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">Invoice Date</label>
                    <input
                      type="date"
                      value={supplierData.invoiceDate}
                      onChange={(e) => setSupplierData({ ...supplierData, invoiceDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">Supplier GSTIN</label>
                    <input
                      type="text"
                      value={supplierData.gstin}
                      onChange={(e) => setSupplierData({ ...supplierData, gstin: e.target.value.toUpperCase() })}
                      placeholder="e.g. 23AAAAA0000A1Z5"
                      className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                </div>
              </div>

              {/* Extracted Items Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold text-[#172B4D] uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#2563EB]" /> Extracted Items ({reviewItems.length} lines)
                  </div>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="px-2.5 py-1 bg-[#DBEAFE] hover:bg-[#BFDBFE] text-[#1E40AF] rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Item
                  </button>
                </div>

                <div className="space-y-2.5">
                  {reviewItems.map((item, idx) => {
                    const isMatched = !item.isNewProduct && item.productId;
                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border transition-all ${
                          item.mathMismatch
                            ? 'bg-amber-50/70 border-amber-300 hover:border-amber-500'
                            : isMatched
                              ? 'bg-white border-[#D8E1EC] hover:border-[#2563EB]'
                              : 'bg-[#FAF5FF] border-[#E9D5FF] hover:border-[#A855F7]'
                        }`}
                      >
                        {/* Item Header & Match Status */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-gray-100">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-mono text-[#64748B] bg-gray-100 px-1.5 py-0.5 rounded font-bold">
                                #{idx + 1}
                              </span>
                              <span className="text-xs font-bold text-[#172B4D] truncate">
                                {item.rawName}
                              </span>
                              {item.caseQty && item.caseQty > 0 && (
                                <span className="text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-mono font-bold">
                                  {item.caseQty} CS
                                </span>
                              )}
                              {item.mathMismatch && (
                                <span className="inline-flex items-center gap-1 text-[10px] bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full font-bold">
                                  <AlertTriangle className="w-3 h-3" /> Check Qty/Rate
                                </span>
                              )}
                              {isMatched ? (
                                <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">
                                  <Check className="w-3 h-3" /> Matched: {item.matchedProductName} ({item.confidence}%)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full font-bold">
                                  <Plus className="w-3 h-3" /> New Product (Will be added to catalog)
                                </span>
                              )}
                            </div>

                            {/* Catalog selector if user wants to change matching */}
                            <div className="flex items-center gap-2 mt-1.5">
                              <label className="text-[10px] font-semibold text-[#64748B] shrink-0">Map to Catalog:</label>
                              <select
                                value={item.isNewProduct ? '__NEW__' : (item.productId || '__NEW__')}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === '__NEW__') {
                                    handleUpdateItem(idx, { isNewProduct: true, productId: undefined });
                                  } else {
                                    const prod = products.find(p => p.id === val);
                                    if (prod) {
                                      handleUpdateItem(idx, {
                                        isNewProduct: false,
                                        productId: prod.id,
                                        matchedProductName: prod.name,
                                        hsnCode: prod.hsnCode,
                                        mrp: prod.mrp,
                                        saleRate: prod.saleRate,
                                        unit: prod.unit
                                      });
                                    }
                                  }
                                }}
                                className="px-2 py-1 bg-white border border-[#D8E1EC] rounded text-[11px] text-[#172B4D] max-w-xs truncate"
                              >
                                <option value="__NEW__">+ Create as New Catalog Item</option>
                                {products.map(p => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} (Cur: {p.stockQty} {p.unit})
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteItem(idx)}
                            className="p-1 text-[#64748B] hover:text-[#B91C1C] rounded hover:bg-red-50 self-end sm:self-auto transition-colors cursor-pointer"
                            title="Remove line item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Editable Rates & Quantities */}
                        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2.5 text-xs font-mono">
                          <div>
                            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">Billed Qty</label>
                            <input
                              type="number"
                              min="1"
                              value={item.qty}
                              onChange={(e) => handleUpdateItem(idx, { qty: Math.max(1, parseInt(e.target.value) || 1) })}
                              className="w-full px-2 py-1 bg-white border border-[#D8E1EC] rounded text-xs font-bold text-[#172B4D] text-right"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-[#15803D] uppercase mb-0.5">+ Free Qty</label>
                            <input
                              type="number"
                              min="0"
                              value={item.freeQty || 0}
                              onChange={(e) => handleUpdateItem(idx, { freeQty: Math.max(0, parseInt(e.target.value) || 0) })}
                              className="w-full px-2 py-1 bg-green-50 border border-green-300 rounded text-xs font-bold text-[#15803D] text-right"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">Purchase Rate ₹</label>
                            <input
                              type="number"
                              step="0.1"
                              value={item.purchaseRate}
                              onChange={(e) => handleUpdateItem(idx, { purchaseRate: parseFloat(e.target.value) || 0 })}
                              className="w-full px-2 py-1 bg-white border border-[#D8E1EC] rounded text-xs font-bold text-[#2563EB] text-right"
                            />
                            {item.percentChange !== undefined && item.percentChange !== 0 && (
                              <div className={`text-[9px] text-right mt-0.5 font-sans font-bold ${item.percentChange > 0 ? 'text-red-600' : 'text-green-600'}`}>
                                {item.percentChange > 0 ? `+${item.percentChange}%` : `${item.percentChange}%`} vs Prev
                              </div>
                            )}
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">MRP ₹</label>
                            <input
                              type="number"
                              step="0.1"
                              value={item.mrp}
                              onChange={(e) => handleUpdateItem(idx, { mrp: parseFloat(e.target.value) || 0 })}
                              className="w-full px-2 py-1 bg-white border border-[#D8E1EC] rounded text-xs text-[#172B4D] text-right"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">
                              GST % {!isGstEnabled && <span className="text-rose-500 font-extrabold">(OFF)</span>}
                            </label>
                            <select
                              disabled={!isGstEnabled}
                              value={isGstEnabled ? item.gstRate : 0}
                              onChange={(e) => handleUpdateItem(idx, { gstRate: parseInt(e.target.value) as GstRate })}
                              className={`w-full px-2 py-1 border rounded text-xs transition-colors ${
                                !isGstEnabled
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed font-medium'
                                  : 'bg-white border-[#D8E1EC] text-[#172B4D]'
                              }`}
                              title={!isGstEnabled ? 'GST is turned OFF for this purchase bill' : 'Select GST Slab'}
                            >
                              {[0, 5, 12, 18, 28].map(g => (
                                <option key={g} value={g}>{g}%</option>
                              ))}
                            </select>
                          </div>

                          <div className="text-right">
                            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">Total Line ₹</label>
                            <div className="py-1 text-xs font-black text-[#172B4D]">
                              {formatCurrency(Number(item.qty || 0) * Number(item.purchaseRate || 0))}
                            </div>
                            <div className="text-[9px] text-[#64748B] font-sans">
                              Net Stock: +{Number(item.qty || 0) + Number(item.freeQty || 0)} {item.unit}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bill Totals Summary & Reconciliation Bar */}
              <div className="p-3 bg-[#F5F9FF] border border-[#D8E1EC] rounded-xl flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
                  <div>
                    <span className="text-[#64748B] block text-[10px] uppercase font-bold">Total Inward Qty</span>
                    <strong className="text-sm font-black text-[#172B4D]">{totalInwardQty} Units</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px] uppercase font-bold">Taxable Subtotal</span>
                    <strong className="text-sm text-[#172B4D]">{formatCurrency(totalSubtotal)}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px] uppercase font-bold">GST Amount</span>
                    <div className="flex items-center gap-1.5">
                      <strong className={`text-sm ${isGstEnabled ? 'text-[#172B4D]' : 'text-slate-400 line-through'}`}>
                        {formatCurrency(totalTax)}
                      </strong>
                      {!isGstEnabled && (
                        <span className="text-[9px] bg-rose-100 text-rose-700 px-1 py-0.2 rounded font-black uppercase">
                          OFF (₹0)
                        </span>
                      )}
                    </div>
                  </div>
                  {billAdjustments !== 0 && (
                    <div>
                      <span className="text-[#64748B] block text-[10px] uppercase font-bold">Adj / Returns</span>
                      <strong className="text-sm text-amber-700">{formatCurrency(billAdjustments)}</strong>
                    </div>
                  )}
                </div>

                <div className="text-right flex items-center gap-4">
                  {printedGrandTotal !== null && (
                    <div>
                      <span className="text-[10px] text-[#64748B] block uppercase font-bold">Printed Bill Total</span>
                      <div className="flex items-center justify-end gap-1.5">
                        <span className="text-sm font-bold text-[#172B4D] font-mono">
                          {formatCurrency(printedGrandTotal)}
                        </span>
                        {reconciliationDiff !== null && Math.abs(reconciliationDiff) <= 5 ? (
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-bold">
                            ✓ Match
                          </span>
                        ) : (
                          <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-mono font-bold">
                            Δ {reconciliationDiff! > 0 ? '+' : ''}{formatCurrency(reconciliationDiff || 0)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] text-[#64748B] block uppercase font-bold">Grand Bill Total</span>
                    <span className="text-lg font-black text-[#15803D] font-mono">
                      {formatCurrency(totalGrand)}
                    </span>
                  </div>
                </div>
              </div>
              </div>
            </div>
          )}

          {/* STEP 4: SUCCESS VIEW */}
          {step === 'SUCCESS' && inwardResult && (
            <div className="py-10 text-center space-y-4">
              <div className="w-16 h-16 bg-green-100 text-[#15803D] rounded-full flex items-center justify-center mx-auto shadow-xs">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <div>
                <h3 className="text-lg font-black text-[#172B4D]">
                  Purchase Bill Inwarded Successfully!
                </h3>
                <p className="text-xs text-[#64748B] mt-1 font-mono">
                  Bill #{supplierData.invoiceNumber} • {supplierData.name}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3 max-w-md mx-auto text-xs tabular-nums pt-2">
                <div className="p-2.5 sm:p-3 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl min-w-0">
                  <div className="text-base sm:text-lg font-black text-[#2563EB] truncate">+{inwardResult.totalStockAdded}</div>
                  <div className="text-[10px] text-[#64748B] uppercase font-bold mt-0.5 truncate">Units Added</div>
                </div>
                <div className="p-2.5 sm:p-3 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl min-w-0">
                  <div className="text-base sm:text-lg font-black text-[#15803D] truncate">{inwardResult.updatedCount}</div>
                  <div className="text-[10px] text-[#64748B] uppercase font-bold mt-0.5 truncate">SKUs Updated</div>
                </div>
                <div className="p-2.5 sm:p-3 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl min-w-0">
                  <div className="text-base sm:text-lg font-black text-[#7E22CE] truncate">{inwardResult.createdCount}</div>
                  <div className="text-[10px] text-[#64748B] uppercase font-bold mt-0.5 truncate">New Products</div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 pt-4">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 py-2 bg-white hover:bg-[#F5F9FF] text-[#172B4D] border border-[#D8E1EC] rounded-xl text-xs font-bold cursor-pointer transition-colors"
                >
                  Scan Another Bill
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  View Inventory & Done
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions (Review step) */}
        {step === 'REVIEW' && (
          <div className="p-3 sm:p-4 bg-[#F5F9FF] border-t border-[#D8E1EC] flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="px-4 py-2 bg-white hover:bg-[#F8FAFC] text-[#64748B] hover:text-[#172B4D] border border-[#D8E1EC] rounded-xl text-xs font-bold cursor-pointer transition-colors"
            >
              Back / Rescan
            </button>

            <div className="flex items-center gap-2.5">
              {/* GST ON / OFF Toggle Button */}
              <button
                type="button"
                onClick={() => setIsGstEnabled(prev => !prev)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 border transition-all cursor-pointer shadow-xs active:scale-95 ${
                  isGstEnabled
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 ring-2 ring-emerald-500/20'
                    : 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100 ring-2 ring-rose-500/20'
                }`}
                title={isGstEnabled ? 'GST is ON. Click to turn GST OFF for this bill (0% tax).' : 'GST is OFF. Click to turn GST ON (apply tax slabs).'}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${isGstEnabled ? 'bg-emerald-600 animate-pulse' : 'bg-rose-600'}`} />
                <span>GST: <strong className="font-mono">{isGstEnabled ? 'ON' : 'OFF'}</strong></span>
              </button>

              <button
                type="button"
                onClick={handleConfirmInward}
                className="px-5 py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl text-xs font-black shadow-md flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
              >
                <Sparkles className="w-4 h-4" /> Confirm & Inward Stock ({totalInwardQty} Units)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
