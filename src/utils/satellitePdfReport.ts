import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AppSettings, SatelliteComparisonRecord } from '../types';
import { SAFETY_DISCLAIMER } from './constants';

function safeImgFormat(dataUrl: string): 'JPEG' | 'PNG' | null {
  if (!dataUrl) return null;
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  return null;
}

export function downloadSatelliteComparisonPdf(
  record: SatelliteComparisonRecord,
  settings?: AppSettings
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 38;
  let y = 0;

  // Header band
  doc.setFillColor(20, 43, 69);
  doc.rect(0, 0, pageWidth, 82, 'F');
  doc.setFillColor(242, 140, 40);
  doc.rect(0, 82, pageWidth, 4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('SiteScan — Satellite Damage Comparison', margin, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('AI Satellite Before & After Disaster Change Detection Report', margin, 56);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Report ID: ${record.reportId}`, pageWidth - margin, 38, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Generated: ${new Date(record.createdAt).toLocaleString()}`,
    pageWidth - margin,
    54,
    { align: 'right' }
  );

  y = 104;

  if (record.isDemo) {
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(217, 119, 6);
    doc.roundedRect(margin, y, pageWidth - margin * 2, 28, 4, 4, 'FD');
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(
      'DEMONSTRATION SAMPLE: This report uses synthetic aligned demonstration imagery for testing only.',
      margin + 12,
      y + 18
    );
    y += 40;
  }

  // Summary metadata table
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [20, 43, 69] },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 118, fillColor: [244, 247, 250] },
      2: { fontStyle: 'bold', cellWidth: 120, fillColor: [244, 247, 250] },
    },
    body: [
      ['Location', record.locationName, 'Disaster Type', record.disasterType],
      [
        'Before Date',
        record.beforeImage.observationDate || 'Unspecified',
        'After Date',
        record.afterImage.observationDate || 'Unspecified',
      ],
      [
        'Before Source',
        record.beforeImage.sourceLabel,
        'After Source',
        record.afterImage.sourceLabel,
      ],
      [
        'Spatial Resolution',
        record.beforeImage.spatialResolution,
        'Confidence',
        `${record.metrics.confidenceLevel} (Alignment ${(record.metrics.alignmentScore * 100).toFixed(0)}%)`,
      ],
      [
        'Area Analyzed',
        record.metrics.totalAreaKm2 != null ? `${record.metrics.totalAreaKm2} km²` : 'Not reliable / N/A',
        'Changed Area Est.',
        record.metrics.changedAreaKm2 != null ? `${record.metrics.changedAreaKm2} km²` : 'Not reliable / N/A',
      ],
      [
        'Zone Breakdown',
        `R:${record.metrics.redZones} O:${record.metrics.orangeZones} Y:${record.metrics.yellowZones} G:${record.metrics.greenZones} Grey:${record.metrics.greyZones}`,
        'Prepared By',
        settings?.organizationName || 'SiteScan Emergency Response',
      ],
    ],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16;

  // Before / After / Heatmap images row
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 43, 69);
  doc.text('Satellite Imagery & Change Intensity Heatmap', margin, y);
  y += 10;

  const imgW = (pageWidth - margin * 2 - 20) / 3;
  const imgH = imgW;

  const addTile = (dataUrl: string, x: number, caption: string) => {
    const fmt = safeImgFormat(dataUrl);
    if (fmt) {
      try {
        doc.addImage(dataUrl, fmt, x, y, imgW, imgH, undefined, 'FAST');
      } catch {
        doc.setDrawColor(203, 213, 225);
        doc.rect(x, y, imgW, imgH);
      }
    } else {
      doc.setDrawColor(203, 213, 225);
      doc.rect(x, y, imgW, imgH);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(caption, x, y + imgH + 12);
  };

  addTile(record.beforeImage.dataUrl, margin, `BEFORE (${record.beforeImage.observationDate})`);
  addTile(record.afterImage.dataUrl, margin + imgW + 10, `AFTER (${record.afterImage.observationDate})`);
  addTile(record.heatmapDataUrl, margin + (imgW + 10) * 2, 'HEATMAP (R/O/Y/G/Grey)');

  y += imgH + 28;

  // Measurement caveat
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const noteLines = doc.splitTextToSize(`Measurement note: ${record.metrics.measurementNote}`, pageWidth - margin * 2);
  doc.text(noteLines, margin, y);
  y += noteLines.length * 10 + 14;

  // AI Vision Analysis
  if (record.aiExplanation) {
    if (y > 620) {
      doc.addPage();
      y = 40;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 43, 69);
    doc.text('AI Visual Change Analysis (Preliminary)', margin, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    const sumLines = doc.splitTextToSize(record.aiExplanation.summary, pageWidth - margin * 2);
    doc.text(sumLines, margin, y);
    y += sumLines.length * 12 + 8;

    const envLines = doc.splitTextToSize(
      `Environmental vs. Disaster Change: ${record.aiExplanation.environmentalVsDamageNote}`,
      pageWidth - margin * 2
    );
    doc.text(envLines, margin, y);
    y += envLines.length * 12 + 12;
  }

  // Detected Change Regions Table
  if (record.regions.length > 0) {
    if (y > 580) {
      doc.addPage();
      y = 40;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 43, 69);
    doc.text('Prioritized Inspection Regions', margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Region', 'Zone', 'Priority', 'Est. km²', 'Primary Indicator / Action']],
      body: record.regions.slice(0, 12).map((r) => [
        r.label,
        r.severity,
        r.priority,
        r.areaKm2 != null ? String(r.areaKm2) : 'N/A',
        `${r.changeIndicators[0] || ''}. ${r.recommendedAction}`,
      ]),
      styles: { fontSize: 7.5, cellPadding: 4, textColor: [20, 43, 69] },
      headStyles: { fillColor: [20, 43, 69], textColor: [255, 255, 255] },
      columnStyles: {
        0: { cellWidth: 112, fontStyle: 'bold' },
        1: { cellWidth: 46 },
        2: { cellWidth: 70, fontStyle: 'bold' },
        3: { cellWidth: 44 },
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  }

  const writeList = (title: string, items: string[]) => {
    if (!items.length) return;
    if (y > 690) {
      doc.addPage();
      y = 40;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(20, 43, 69);
    doc.text(title, margin, y);
    y += 13;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    for (const item of items) {
      const lines = doc.splitTextToSize(`• ${item}`, pageWidth - margin * 2 - 8);
      if (y + lines.length * 11 > 770) {
        doc.addPage();
        y = 40;
      }
      doc.text(lines, margin + 4, y);
      y += lines.length * 11 + 2;
    }
    y += 8;
  };

  if (record.aiExplanation) {
    writeList('Detected Visual Changes', record.aiExplanation.visualChangesDetected);
    writeList('Recommended Inspection Actions', record.aiExplanation.recommendedInspectionActions);
    writeList('Limitations & Uncertainties', [
      ...record.aiExplanation.uncertainOrObscuredAreas,
      ...record.aiExplanation.limitations,
    ]);
  }

  // Disclaimer footer box
  if (y > 700) {
    doc.addPage();
    y = 40;
  }
  const discText = `${SAFETY_DISCLAIMER} Satellite image change detection highlights visible surface differences only and never confirms structural safety or damage counts.`;
  const discLines = doc.splitTextToSize(discText, pageWidth - margin * 2 - 20);
  const discH = discLines.length * 11 + 24;
  doc.setFillColor(244, 247, 250);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, pageWidth - margin * 2, discH, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(20, 43, 69);
  doc.text('IMPORTANT LIMITATIONS & SAFETY DISCLAIMER', margin + 10, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(discLines, margin + 10, y + 26);

  const safeLoc = record.locationName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
  doc.save(`SiteScan_SatCompare_${record.reportId}_${safeLoc}.pdf`);
}
