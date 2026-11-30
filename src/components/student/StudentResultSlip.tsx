import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Student } from '../../types';
import { Printer, Download, X } from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { motion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import { useUI } from '../UIProvider';

const logoImage = '/pwa-512x512.png';

export interface ModuleSummarySlipRow {
  module: { id: string; code: string; name: string };
  courseworkPct: number | null;
  examPct: number | null;
  finalPct: number;
  letter: string;
  gradePoint: number;
  remarks: string;
}

interface ResultSlipProps {
  student: Student;
  results: { mod: any; asn: any; sub: any }[];
  moduleSummaries?: ModuleSummarySlipRow[];
  cumulativeGpa?: number;
  onClose: () => void;
}

export default function StudentResultSlip({
  student,
  results,
  moduleSummaries = [],
  cumulativeGpa,
  onClose,
}: ResultSlipProps) {
  const { toast } = useUI();
  const slipRef = useRef<HTMLDivElement>(null);
  const [isDownloading, setIsDownloading] = React.useState(false);
  const [photoBase64, setPhotoBase64] = React.useState<string | null>(null);
  const [logoBase64, setLogoBase64] = React.useState<string>(logoImage);

  React.useEffect(() => {
    // Convert logo to base64 to prevent html-to-image CORS/fetch issues on some environments
    fetch(logoImage)
      .then(res => res.blob())
      .then(blob => {
        const reader = new FileReader();
        reader.onloadend = () => setLogoBase64(reader.result as string);
        reader.readAsDataURL(blob);
      })
      .catch(err => console.warn("Could not convert logo to base64", err));

    if (student.photoUrl) {
      fetch(student.photoUrl)
        .then(res => res.blob())
        .then(blob => {
          const reader = new FileReader();
          reader.onloadend = () => setPhotoBase64(reader.result as string);
          reader.readAsDataURL(blob);
        })
        .catch(err => {
          console.warn("Could not load student photo as base64 for PDF", err);
          // If we fallback to the raw URL and it has CORS issues, html-to-image will crash with Unknown error.
          // It's safer to just not show the photo if we can't base64 it for PDF generation.
          setPhotoBase64(null); 
        });
    }
  }, [student.photoUrl]);

  const hasModuleRows = moduleSummaries.length > 0;
  const totalCourses = hasModuleRows ? moduleSummaries.length : results.length;
  const totalEarned = results.reduce((acc, curr) => acc + (Number(curr.sub.grade) || 0), 0);
  const totalPossible = results.reduce((acc, curr) => acc + (Number(curr.asn.marks) || 0), 0);
  const overallPercentage = hasModuleRows
    ? moduleSummaries.reduce((acc, m) => acc + m.finalPct, 0) / moduleSummaries.length
    : totalPossible > 0
    ? (totalEarned / totalPossible) * 100
    : 0;
  const overallResult = totalCourses > 0 && overallPercentage >= 50 ? 'PASS' : 'FAIL';
  const computedGpa =
    cumulativeGpa !== undefined
      ? cumulativeGpa
      : hasModuleRows
      ? moduleSummaries.reduce((acc, m) => acc + m.gradePoint, 0) / moduleSummaries.length
      : 0;

  const handleDownload = async () => {
    if (!slipRef.current) return;
    setIsDownloading(true);
    // Wait for state to apply before capturing
    await new Promise(r => setTimeout(r, 100));
    try {
      const element = slipRef.current;
      
      const imgData = await toPng(element, { 
        quality: 1.0,
        backgroundColor: '#ffffff',
        pixelRatio: 2,
        skipFonts: true,
        fontEmbedCSS: '',
        style: {
          transform: 'scale(1)',
          transformOrigin: 'top left',
        }
      });
      
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      
      const imgProps = pdf.getImageProperties(imgData);
      const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
      
      let position = 0;
      let heightLeft = pdfHeight;
      
      // Add first page
      pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
      heightLeft -= pageHeight;
      
      // Add subsequent pages if content overflows one A4 page
      while (heightLeft > 0) {
        position = position - pageHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;
      }
      
      try {
        pdf.save(`${student.regNumber || 'Student'}_Result_Slip.pdf`);
      } catch (saveError) {
        const pdfBlob = pdf.output('blob');
        const pdfUrl = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = pdfUrl;
        a.download = `${student.regNumber || 'Student'}_Result_Slip.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch (error: any) {
      console.error('Error generating PDF', error);
      toast.error(`Failed to generate PDF: ${error.message || 'Unknown error'}`);
    } finally {
      setIsDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return createPortal(
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[9999] flex justify-center bg-black/60 backdrop-blur-sm p-4 sm:p-8 print:p-0 print:bg-white overflow-y-auto"
    >
      <div className="fixed top-4 right-4 flex space-x-3 print:hidden z-[60]">
        <button onClick={handlePrint} className="flex items-center px-4 py-2 bg-white text-gray-800 rounded-lg shadow hover:bg-gray-50 font-semibold transition-colors">
          <Printer className="w-4 h-4 mr-2 hidden sm:block" />
          Print
        </button>
        <button onClick={handleDownload} className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg shadow hover:bg-blue-700 font-semibold transition-colors">
          <Download className="w-4 h-4 mr-2 hidden sm:block" />
          PDF
        </button>
        <button onClick={onClose} className="p-2 bg-white/20 text-white rounded-lg hover:bg-white/30 transition-colors">
          <X className="w-6 h-6" />
        </button>
      </div>

      <div className={`w-full max-w-4xl my-auto print:m-0 mt-16 sm:mt-auto mb-16 sm:mb-auto ${isDownloading ? 'overflow-visible' : 'overflow-x-auto'}`}>
        <div 
          id="result-slip-content"
          ref={slipRef}
          className={`bg-white text-gray-900 shadow-2xl sm:rounded-2xl overflow-hidden print:shadow-none print:rounded-none mx-auto p-6 sm:p-10 flex flex-col ${isDownloading ? 'w-[794px] min-h-[1123px]' : 'w-full'}`}
          style={isDownloading ? { boxSizing: 'border-box' } : {}}
        >
          {/* Header */}
          <div className="flex flex-col items-center border-b-4 border-black pb-8 mb-8 text-center space-y-5" style={{ borderColor: '#000000' }}>
            <img src={logoBase64} alt="Logo" className="w-32 h-32 sm:w-40 sm:h-40 object-contain shadow-sm rounded-2xl p-3 bg-white border border-slate-100" />
            <div className="flex flex-col items-center justify-center">
              <h1 className="font-extrabold tracking-normal text-black text-4xl sm:text-5xl pb-2" style={{ color: '#000000', lineHeight: '1.3', fontFamily: "Georgia, 'Times New Roman', serif" }}>Jirvinho Software World</h1>
              <p className="font-bold tracking-widest uppercase mt-2 text-black text-sm sm:text-base" style={{ color: '#000000', lineHeight: '1.4' }}>Excellence in Education Technology</p>
            </div>
            <div className="w-24 h-1 bg-black rounded-full my-5" style={{ backgroundColor: '#000000' }}></div>
            <div className="flex flex-col items-center justify-center">
              <h2 className="font-extrabold pb-3 text-black text-2xl sm:text-3xl uppercase" style={{ color: '#000000', lineHeight: '1.4' }}>OFFICIAL STUDENT RESULT SLIP</h2>
              <div className={`flex flex-wrap text-sm font-bold text-black items-center justify-center gap-3 mt-2 ${isDownloading ? 'flex-row' : 'flex-col sm:flex-row print:flex-row'}`}>
                <span className="bg-gray-100 text-black px-4 py-1.5 rounded-full border border-gray-300 shadow-sm" style={{ color: '#000000', backgroundColor: '#f3f4f6', borderColor: '#d1d5db' }}>
                  Academic Year: {new Date().getFullYear()}/{new Date().getFullYear() + 1}
                </span>
                <span className="bg-gray-100 text-black px-4 py-1.5 rounded-full border border-gray-300 shadow-sm" style={{ color: '#000000', backgroundColor: '#f3f4f6', borderColor: '#d1d5db' }}>
                  Generated: {new Date().toLocaleDateString()}
                </span>
              </div>
            </div>
          </div>

          {/* Student Information */}
          <div className={`bg-slate-50 border border-slate-200 rounded-xl mb-8 flex shadow-sm ${isDownloading ? 'p-6 flex-row items-start space-y-0 space-x-6 text-left' : 'p-4 sm:p-6 print:p-6 flex-col sm:flex-row print:flex-row items-center sm:items-start print:items-start space-y-4 sm:space-y-0 print:space-y-0 sm:space-x-6 print:space-x-6 text-center sm:text-left print:text-left'}`}>
            <div className="w-24 h-24 bg-blue-100 border-2 border-blue-200 rounded-lg flex items-center justify-center shrink-0 overflow-hidden relative z-10 student-photo">
              {photoBase64 ? (
                <img src={photoBase64} alt={student.fullName} className="w-full h-full object-cover" />
              ) : (
                <span className="text-blue-500 font-bold text-xs p-2">No Photo<br/>Provided</span>
              )}
            </div>
            <div className={`grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-4 w-full print:grayscale`}>
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Full Name</p>
                <p className="text-lg font-bold text-gray-800">{student.fullName}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Registration Number</p>
                <p className="text-lg font-bold text-blue-700">{student.regNumber}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Programme / Course</p>
                <p className="text-md font-semibold text-gray-700">{student.course}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Year of Study</p>
                <p className="text-md font-semibold text-gray-700">Year {student.year || 1}</p>
              </div>
            </div>
          </div>

          {/* Results Table */}
          <div className={`mb-8 overflow-x-auto overflow-y-hidden rounded-xl border border-gray-200 shadow-sm print:grayscale`}>
            <table className="w-full text-left border-collapse min-w-[500px] sm:min-w-full">
              <thead>
                <tr className="bg-blue-600 text-white">
                  <th className="py-3 px-4 text-xs font-bold uppercase tracking-wider">Course Code</th>
                  <th className="py-3 px-4 text-xs font-bold uppercase tracking-wider">Course Name</th>
                  {hasModuleRows && (
                    <>
                      <th className="py-3 px-4 text-xs font-bold uppercase tracking-wider">CW</th>
                      <th className="py-3 px-4 text-xs font-bold uppercase tracking-wider">Exam</th>
                    </>
                  )}
                  <th className="py-3 px-4 text-xs font-bold uppercase tracking-wider">Score %</th>
                  <th className="py-3 px-4 text-xs font-bold uppercase tracking-wider">Grade</th>
                  {hasModuleRows && (
                    <th className="py-3 px-4 text-xs font-bold uppercase tracking-wider">GP</th>
                  )}
                  <th className="py-3 px-4 text-xs font-bold uppercase tracking-wider">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white">
                {hasModuleRows ? (
                  moduleSummaries.map((row, idx) => {
                    let badgeColor = 'bg-red-100 text-red-800 border-red-200';
                    if (row.letter === 'A') badgeColor = 'bg-green-100 text-green-800 border-green-200';
                    else if (row.letter === 'B') badgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                    else if (row.letter === 'C') badgeColor = 'bg-blue-100 text-blue-800 border-blue-200';
                    else if (row.letter === 'D') badgeColor = 'bg-amber-100 text-amber-800 border-amber-200';

                    return (
                      <tr key={row.module.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                        <td className="py-3 px-4 text-sm font-bold text-gray-700">{row.module.code}</td>
                        <td className="py-3 px-4 text-sm font-semibold text-gray-900">{row.module.name}</td>
                        <td className="py-3 px-4 text-sm font-medium text-gray-600">
                          {row.courseworkPct !== null ? `${Math.round(row.courseworkPct)}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-sm font-medium text-gray-600">
                          {row.examPct !== null ? `${Math.round(row.examPct)}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-sm font-bold text-gray-800">{Math.round(row.finalPct)}%</td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center justify-center px-2.5 py-1 rounded-md text-xs font-bold border ${badgeColor}`}>
                            {row.letter}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-sm font-bold text-gray-700">{row.gradePoint.toFixed(1)}</td>
                        <td className="py-3 px-4 text-sm text-gray-600 font-medium italic">{row.remarks}</td>
                      </tr>
                    );
                  })
                ) : (
                  results.map((res, idx) => {
                    const marksEarned = Number(res.sub.grade) || 0;
                    const marksTotal = Number(res.asn.marks) || 0;
                    const percent = marksTotal > 0 ? (marksEarned / marksTotal) * 100 : 0;
                    let gradeLetter = 'F';
                    let badgeColor = 'bg-red-100 text-red-800 border-red-200';

                    if (percent >= 80) { gradeLetter = 'A'; badgeColor = 'bg-green-100 text-green-800 border-green-200'; }
                    else if (percent >= 70) { gradeLetter = 'B'; badgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-200'; }
                    else if (percent >= 60) { gradeLetter = 'C'; badgeColor = 'bg-blue-100 text-blue-800 border-blue-200'; }
                    else if (percent >= 50) { gradeLetter = 'D'; badgeColor = 'bg-amber-100 text-amber-800 border-amber-200'; }

                    return (
                      <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                        <td className="py-3 px-4 text-sm font-bold text-gray-700">{res.mod.code}</td>
                        <td className="py-3 px-4 text-sm font-semibold text-gray-900">{res.mod.name}</td>
                        <td className="py-3 px-4 text-sm font-bold text-gray-700">{Math.round(percent)}%</td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center justify-center px-2.5 py-1 rounded-md text-xs font-bold border ${badgeColor}`}>
                            {gradeLetter}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-sm text-gray-600 font-medium italic">
                          {percent >= 50 ? 'Pass' : 'Fail'}
                        </td>
                      </tr>
                    );
                  })
                )}
                {totalCourses === 0 && (
                  <tr>
                    <td colSpan={hasModuleRows ? 8 : 5} className="py-8 text-center text-gray-500 font-medium">No results found for this student.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Performance Summary */}
          <div className={`grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8 print:grayscale`}>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex items-center justify-between shadow-sm">
              <div>
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Total Courses</p>
                <p className="text-3xl font-extrabold text-blue-700">{totalCourses}</p>
              </div>
              <div className="w-11 h-11 bg-blue-100 rounded-full flex items-center justify-center text-blue-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
              </div>
            </div>
            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-5 flex items-center justify-between shadow-sm">
              <div>
                <p className="text-xs font-bold text-indigo-600 uppercase tracking-wider mb-1">Cumulative GPA</p>
                <p className="text-3xl font-extrabold text-indigo-800">{computedGpa.toFixed(2)} <span className="text-sm font-bold text-indigo-500">/ 4.00</span></p>
              </div>
            </div>
            <div className={`border rounded-xl p-5 flex items-center justify-between shadow-sm ${overallResult === 'PASS' ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
              <div>
                <p className={`text-xs font-bold uppercase tracking-wider mb-1 ${overallResult === 'PASS' ? 'text-green-600' : 'text-red-600'}`}>Overall Result</p>
                <p className={`text-3xl font-extrabold ${overallResult === 'PASS' ? 'text-green-700' : 'text-red-700'}`}>{overallResult}</p>
              </div>
              <div className={`w-11 h-11 rounded-full flex items-center justify-center ${overallResult === 'PASS' ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}`}>
                {overallResult === 'PASS' ? (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                )}
              </div>
            </div>
          </div>

          {/* Lecturer's Comment */}
          <div className={`mb-8 print:grayscale`}>
            <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider mb-2">Lecturer's Comment</h3>
            <div className="w-full h-20 border-b-2 border-dashed border-gray-300 relative">
              <span className="absolute bottom-1 left-0 text-gray-400 italic text-sm">Excellent performance, keep it up!</span>
            </div>
          </div>

          {/* Verification */}
          <div className={`flex flex-row justify-between items-end mb-16 pt-6 gap-2 print:grayscale`}>
            <div className="text-left">
              <p className="text-xs font-bold text-gray-500 uppercase mb-1">Verification Code</p>
              <p className="text-lg font-mono font-bold text-gray-800 tracking-wider">JRV-{Math.floor(Math.random() * 90000) + 10000}</p>
            </div>
            <div className="flex flex-col items-center">
              <div className="w-20 h-20 bg-gray-100 border border-gray-300 rounded-lg flex items-center justify-center mb-2 shadow-inner">
                 <QRCodeSVG value={`https://www.jirvinhosoftwareworld.com/verify/${student.regNumber}`} size={64} level={"M"} />
              </div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">Scan to Verify</span>
            </div>
            <div className="text-center">
              <div className="w-48 h-12 border-b border-gray-400 mb-2 relative">
                <svg className="absolute bottom-1 left-4 w-32 h-10 text-blue-900/60" viewBox="0 0 200 60" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 40 Q40 10 60 40 T100 40 T140 20 T180 50" />
                  <path d="M40 30 Q70 50 120 30" />
                </svg>
              </div>
              <p className="text-xs font-bold text-gray-700 uppercase">Authorized Signature</p>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-auto pt-8 pb-4 w-full print:grayscale">
            <div className={`border-t border-gray-200 pt-6 flex text-xs text-gray-500 font-medium ${isDownloading ? 'flex-row justify-between items-center space-y-0' : 'flex-col sm:flex-row print:flex-row justify-between items-center space-y-4 sm:space-y-0 print:space-y-0'}`}>
              <div className={`space-y-1 ${isDownloading ? 'text-left' : 'text-center sm:text-left print:text-left'}`}>
                <p className="font-bold text-gray-700">Jirvinho software world</p>
                <p>jirvinhosoftwareworld@gmail.com</p>
              </div>
              <div className={`space-y-1 ${isDownloading ? 'text-center' : 'text-center print:text-center'}`}>
                <p>Tel: 0700400063 / 0760289823</p>
                <p>www.jirvinhosoftwareworld.com</p>
              </div>
              <div className={`space-y-1 ${isDownloading ? 'text-right' : 'text-center sm:text-right print:text-right'}`}>
                <p>&copy; {new Date().getFullYear()} All rights reserved.</p>
                <p>Ref: JSW-RSLIP-{new Date().getFullYear()}</p>
              </div>
            </div>
          </div>

        </div>
      </div>
      
      {/* Global styles for printing */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #root {
            visibility: hidden;
          }
          .fixed.inset-0 {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: 100%;
            background: white !important;
          }
          .fixed.inset-0 * {
            visibility: visible;
          }
          .fixed.inset-0, .fixed.inset-0 > div, .bg-white {
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
          }
          /* Ensure text colors are preserved in print */
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
          
          /* We don't want page breaks inside the slip */
          .bg-white {
            page-break-inside: avoid;
            page-break-after: auto;
          }
        }
      `}</style>
    </motion.div>,
    document.body
  );
}
