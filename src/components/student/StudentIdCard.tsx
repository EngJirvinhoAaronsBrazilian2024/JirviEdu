import React, { useEffect, useRef, useState } from 'react';
import { Student } from '../../types';
import {
  CheckCircle2,
  AlertCircle,
  Download,
  Printer,
  QrCode,
  CreditCard,
  Loader2,
  ShieldCheck,
  Mail,
  Calendar,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import clsx from 'clsx';
import { useUI } from '../UIProvider';

const logoImage = '/pwa-512x512.png';

export default function StudentIdCard({ student }: { student: Student | null }) {
  const { toast } = useUI();
  const exportSheetRef = useRef<HTMLDivElement>(null);
  const [activeFace, setActiveFace] = useState<'front' | 'back'>('front');
  const [isDownloading, setIsDownloading] = useState(false);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [logoBase64, setLogoBase64] = useState<string>(logoImage);
  const [showQrPayload, setShowQrPayload] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(logoImage)
      .then((res) => res.blob())
      .then((blob) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          if (active && typeof reader.result === 'string') {
            setLogoBase64(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {});

    if (student?.photoUrl) {
      fetch(student.photoUrl)
        .then((res) => {
          if (!res.ok) throw new Error('Photo fetch failed');
          return res.blob();
        })
        .then((blob) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (active && typeof reader.result === 'string') {
              setPhotoBase64(reader.result);
            }
          };
          reader.readAsDataURL(blob);
        })
        .catch(() => {
          if (active) setPhotoBase64(null);
        });
    } else {
      setPhotoBase64(null);
    }

    return () => {
      active = false;
    };
  }, [student?.photoUrl]);

  if (!student) {
    return (
      <div className="py-24 flex flex-col items-center justify-center">
        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-[var(--text-main)] font-semibold">Loading Student ID Card...</p>
      </div>
    );
  }

  const isActive = student.status !== 'inactive';
  const currentYear = new Date().getFullYear();
  const academicYear = `${currentYear}/${currentYear + 1}`;
  const issuedDate = student.createdAt
    ? new Date(student.createdAt).toLocaleDateString()
    : new Date().toLocaleDateString();
  const qrVerificationUrl = `https://www.jirvinhosoftwareworld.com/verify/${encodeURIComponent(
    student.regNumber
  )}?id=${encodeURIComponent(student.id)}&status=${encodeURIComponent(student.status || 'active')}`;

  const handleDownloadPdf = async () => {
    if (!exportSheetRef.current) return;
    setIsDownloading(true);
    await new Promise((r) => setTimeout(r, 120));

    try {
      const imgData = await toPng(exportSheetRef.current, {
        quality: 1.0,
        backgroundColor: '#ffffff',
        pixelRatio: 2,
        skipFonts: true,
        fontEmbedCSS: '',
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const imgProps = pdf.getImageProperties(imgData);
      const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

      pdf.addImage(imgData, 'PNG', 0, 10, pdfWidth, pdfHeight);

      const safeFilename = `${(student.regNumber || 'Student').replace(/[^a-zA-Z0-9_-]/g, '_')}_Student_ID.pdf`;
      try {
        pdf.save(safeFilename);
      } catch {
        const pdfBlob = pdf.output('blob');
        const pdfUrl = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = pdfUrl;
        a.download = safeFilename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(pdfUrl), 3000);
      }
      toast.success('Digital Student ID PDF downloaded.');
    } catch (err: any) {
      console.error('Failed to generate ID card PDF', err);
      toast.error(err?.message || 'Could not generate ID card PDF.');
    } finally {
      setIsDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const renderFrontCard = (forceLight = false) => (
    <div
      className={clsx(
        'rounded-2xl overflow-hidden border shadow-sm flex flex-col justify-between min-h-[275px]',
        forceLight
          ? 'bg-white border-slate-300 text-slate-900'
          : 'bg-[var(--bg-card)] border-[var(--border-strong)] text-[var(--text-main)]'
      )}
    >
      {/* Top Institution Bar */}
      <div className="bg-slate-800 text-white px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={logoBase64}
            alt="Jirvinho Software World"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-lg object-contain bg-white p-1 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight truncate">Jirvinho Software World</p>
            <p className="text-[11px] text-slate-300 font-medium truncate">
              Official Student Identification
            </p>
          </div>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
          {academicYear}
        </span>
      </div>

      {/* Card Body */}
      <div className="p-5 sm:p-6 flex flex-col sm:flex-row gap-5 items-center sm:items-start flex-1">
        <div
          className={clsx(
            'w-24 h-28 rounded-xl overflow-hidden border flex items-center justify-center shrink-0',
            forceLight
              ? 'bg-slate-100 border-slate-300'
              : 'bg-[var(--bg-app)] border-[var(--border-strong)]'
          )}
        >
          {photoBase64 ? (
            <img
              src={photoBase64}
              alt={student.fullName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-2xl font-bold text-blue-600">
              {student.fullName?.charAt(0) || 'S'}
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0 w-full space-y-3 text-center sm:text-left">
          <div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight truncate">
              {student.fullName}
            </h2>
            <p
              className={clsx(
                'text-xs font-mono tabular-nums font-bold mt-0.5',
                forceLight ? 'text-blue-700' : 'text-blue-600 dark:text-blue-400'
              )}
            >
              {student.regNumber}
            </p>
          </div>

          <div
            className={clsx(
              'grid grid-cols-2 gap-3 pt-2 border-t text-left',
              forceLight ? 'border-slate-200' : 'border-[var(--border-subtle)]'
            )}
          >
            <div>
              <span
                className={clsx(
                  'block text-[11px] font-semibold',
                  forceLight ? 'text-slate-500' : 'text-muted'
                )}
              >
                Programme
              </span>
              <span className="text-xs sm:text-sm font-bold block truncate" title={student.course}>
                {student.course || 'General Studies'}
              </span>
            </div>
            <div>
              <span
                className={clsx(
                  'block text-[11px] font-semibold',
                  forceLight ? 'text-slate-500' : 'text-muted'
                )}
              >
                Year of Study
              </span>
              <span className="text-xs sm:text-sm font-bold tabular-nums block">
                Year {student.year || 1}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Strip */}
      <div
        className={clsx(
          'px-5 py-3 border-t flex items-center justify-between gap-3 text-xs',
          forceLight
            ? 'bg-slate-50 border-slate-200 text-slate-600'
            : 'bg-[var(--bg-app)] border-[var(--border-subtle)] text-muted'
        )}
      >
        <div className="flex items-center gap-1.5 font-bold">
          {isActive ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-emerald-700 dark:text-emerald-400">Active Student</span>
            </>
          ) : (
            <>
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
              <span className="text-red-700 dark:text-red-400">Inactive</span>
            </>
          )}
        </div>
        <span className="font-mono tabular-nums text-[11px]">Issued {issuedDate}</span>
      </div>
    </div>
  );

  const renderBackCard = (forceLight = false) => (
    <div
      className={clsx(
        'rounded-2xl overflow-hidden border shadow-sm flex flex-col justify-between min-h-[275px]',
        forceLight
          ? 'bg-white border-slate-300 text-slate-900'
          : 'bg-[var(--bg-card)] border-[var(--border-strong)] text-[var(--text-main)]'
      )}
    >
      <div
        className={clsx(
          'px-5 py-3.5 border-b flex items-center justify-between gap-2',
          forceLight
            ? 'bg-slate-50 border-slate-200'
            : 'bg-[var(--bg-app)] border-[var(--border-subtle)]'
        )}
      >
        <span className="text-xs font-bold tracking-tight flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          Digital Verification Pass
        </span>
        <span
          className={clsx(
            'text-[11px] font-mono tabular-nums',
            forceLight ? 'text-slate-500' : 'text-muted'
          )}
        >
          JRV-ID-{student.regNumber}
        </span>
      </div>

      <div className="p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-6 flex-1">
        <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm shrink-0">
          <QRCodeSVG value={qrVerificationUrl} size={124} level="M" />
        </div>

        <div className="flex-1 min-w-0 space-y-2.5 text-center sm:text-left">
          <p className="text-sm font-bold">Scan to Verify Enrollment</p>
          <p
            className={clsx(
              'text-xs leading-relaxed',
              forceLight ? 'text-slate-600' : 'text-muted'
            )}
          >
            This digital card identifies the holder as an enrolled student at Jirvinho Software
            World. Present this QR pass for campus check-ins and exam verification.
          </p>
          <div
            className={clsx(
              'pt-2 border-t text-xs space-y-1',
              forceLight
                ? 'border-slate-200 text-slate-600'
                : 'border-[var(--border-subtle)] text-muted'
            )}
          >
            <p className="truncate">
              <span className="font-semibold">Email:</span> {student.email}
            </p>
            <p>
              <span className="font-semibold">Registrar:</span> jirvinhosoftwareworld@gmail.com
            </p>
          </div>
        </div>
      </div>

      <div
        className={clsx(
          'px-5 py-3 border-t flex items-center justify-between text-[11px]',
          forceLight
            ? 'bg-slate-50 border-slate-200 text-slate-500'
            : 'bg-[var(--bg-app)] border-[var(--border-subtle)] text-muted'
        )}
      >
        <span>Tel: 0700400063 / 0760289823</span>
        <span>Valid for {academicYear}</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-main)] flex items-center gap-3">
            <CreditCard className="w-8 h-8 text-blue-600 dark:text-blue-400 shrink-0" />
            Digital Student ID Card
          </h1>
          <p className="mt-2 text-muted font-medium">
            Present your scannable student ID on mobile or download a printable PDF copy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-main)] hover:bg-[var(--bg-app)] font-bold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4 mr-2" />
            Print
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isDownloading}
            className="inline-flex items-center px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isDownloading ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-2" />
            )}
            {isDownloading ? 'Generating PDF...' : 'Download PDF'}
          </button>
        </div>
      </div>

      {/* Mobile Face Toggle */}
      <div className="md:hidden flex justify-center print:hidden">
        <div className="inline-flex p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-strong)]">
          <button
            type="button"
            onClick={() => setActiveFace('front')}
            className={clsx(
              'px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer',
              activeFace === 'front'
                ? 'bg-blue-600 text-white'
                : 'text-muted hover:text-[var(--text-main)]'
            )}
          >
            Front of ID
          </button>
          <button
            type="button"
            onClick={() => setActiveFace('back')}
            className={clsx(
              'px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer',
              activeFace === 'back'
                ? 'bg-blue-600 text-white'
                : 'text-muted hover:text-[var(--text-main)]'
            )}
          >
            QR Verification Back
          </button>
        </div>
      </div>

      {/* Interactive Display (Side-by-side on desktop, toggled on mobile) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 print:hidden">
        <div className={clsx(activeFace === 'front' ? 'block' : 'hidden md:block')}>
          {renderFrontCard(false)}
        </div>
        <div className={clsx(activeFace === 'back' ? 'block' : 'hidden md:block')}>
          {renderBackCard(false)}
        </div>
      </div>

      {/* Student Verification Summary & QR Inspector */}
      <div className="premium-card p-6 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--text-main)] flex items-center gap-2">
              <QrCode className="w-4 h-4 text-blue-500" />
              Verification Metadata
            </h3>
            <p className="text-xs text-muted mt-0.5">
              Details encoded in your scannable institutional QR code.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowQrPayload((v) => !v)}
            className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline self-start sm:self-auto cursor-pointer"
          >
            {showQrPayload ? 'Hide QR Payload' : 'Inspect QR Payload'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--border-subtle)] text-sm">
          <div className="flex items-center gap-2.5 text-muted">
            <Mail className="w-4 h-4 shrink-0" />
            <span className="truncate text-[var(--text-main)] font-medium">{student.email}</span>
          </div>
          <div className="flex items-center gap-2.5 text-muted">
            <Calendar className="w-4 h-4 shrink-0" />
            <span className="text-[var(--text-main)] font-medium tabular-nums">
              Academic Year {academicYear}
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-muted">
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-500" />
            <span className="text-[var(--text-main)] font-medium font-mono tabular-nums">
              {student.regNumber}
            </span>
          </div>
        </div>

        {showQrPayload && (
          <div className="p-3 rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] font-mono text-xs text-muted break-all">
            {qrVerificationUrl}
          </div>
        )}
      </div>

      {/* Off-screen Print & High-DPI Light-Mode PDF Export Sheet */}
      <div
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 pointer-events-none print:static print:left-0 print:pointer-events-auto"
      >
        <div
          ref={exportSheetRef}
          className="w-[794px] bg-white text-slate-900 p-10 space-y-8"
          style={{ boxSizing: 'border-box' }}
        >
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4">
            <div className="flex items-center gap-3">
              <img src={logoBase64} alt="Logo" className="w-12 h-12 object-contain" />
              <div>
                <h1 className="text-xl font-extrabold text-slate-900">Jirvinho Software World</h1>
                <p className="text-xs font-semibold text-slate-600">
                  Official Digital Student Identity Card
                </p>
              </div>
            </div>
            <div className="text-right text-xs font-mono text-slate-600">
              <p>Academic Year: {academicYear}</p>
              <p>Reg: {student.regNumber}</p>
            </div>
          </div>

          <div className="space-y-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Front Side
              </p>
              {renderFrontCard(true)}
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Back Side — Verification Pass
              </p>
              {renderBackCard(true)}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 flex items-center justify-between text-xs text-slate-500">
            <span>Jirvinho Software World · jirvinhosoftwareworld@gmail.com</span>
            <span>Generated {new Date().toLocaleDateString()}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
