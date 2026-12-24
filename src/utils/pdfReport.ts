import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AppSettings, BuildingRecord } from '../types';
import { SAFETY_DISCLAIMER } from './constants';

export function downloadAssessmentPdf(
  record: BuildingRecord,
  settings?: AppSettings
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let y = 0;

  // Header band
  doc.setFillColor(20, 43, 69); // #142B45 Deep Navy
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setFillColor(242, 140, 40); // #F28C28 Emergency Orange accent strip
  doc.rect(0, 84, pageWidth, 4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('SiteScan', margin, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    'See Disasters. Understand Damage. Prioritize Response.',
    margin,
    58
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Report ID: ${record.reportId}`, pageWidth - margin, 40, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Date: ${new Date(record.assessedAt).toLocaleString()}`,
    pageWidth - margin,
    56,
    { align: 'right' }
  );

  y = 114;

  // Classification + Priority Banner
  const priorityColorMap: Record<string, [number, number, number]> = {
    CRITICAL: [214, 69, 69],
    HIGH: [242, 140, 40],
    MEDIUM: [47, 111, 159],
    LOW: [38, 155, 105],
  };
  const [pr, pg, pb] = priorityColorMap[record.priority.level] ?? [20, 43, 69];

  doc.setFillColor(244, 247, 250);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 62, 6, 6, 'F');
  doc.setDrawColor(214, 224, 234);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 62, 6, 6, 'S');

  doc.setTextColor(92, 109, 128);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('VISIBLE DAMAGE CLASSIFICATION', margin + 14, y + 20);
  doc.setTextColor(20, 43, 69);
  doc.setFontSize(14);
  doc.text(record.analysis.damageCategory, margin + 14, y + 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(70, 88, 107);
  doc.text(
    `AI Visual Confidence: ${record.analysis.confidenceLevel} (${record.analysis.confidenceScore}%)`,
    margin + 14,
    y + 53
  );

  doc.setTextColor(pr, pg, pb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('EMERGENCY PRIORITY', pageWidth - margin - 14, y + 20, {
    align: 'right',
  });
  doc.setFontSize(16);
  doc.text(record.priority.level, pageWidth - margin - 14, y + 40, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Triage Score: ${record.priority.score}/100`,
    pageWidth - margin - 14,
    y + 53,
    { align: 'right' }
  );

  y += 78;

  if (record.priority.immediateHumanResponse) {
    doc.setFillColor(253, 242, 242);
    doc.setDrawColor(214, 69, 69);
    doc.roundedRect(margin, y, pageWidth - margin * 2, 34, 4, 4, 'FD');
    doc.setTextColor(180, 35, 35);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(
      'IMMEDIATE HUMAN EMERGENCY RESPONSE FLAGGED: People reported trapped or injured.',
      margin + 12,
      y + 21
    );
    y += 46;
  }

  // Building Information Table
  doc.setTextColor(20, 43, 69);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Building & Incident Details', margin, y + 10);
  y += 16;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 6, textColor: [20, 43, 69] },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 130, fillColor: [244, 247, 250] },
      2: { fontStyle: 'bold', cellWidth: 120, fillColor: [244, 247, 250] },
    },
    body: [
      ['Building ID', record.buildingId, 'Disaster Type', record.disasterType],
      ['Building Name', record.buildingName, 'Inspection Status', record.inspectionStatus],
      ['Location', record.location, 'Occupancy Status', record.occupancyStatus],
      [
        'Coordinates',
        record.latitude != null && record.longitude != null
          ? `${record.latitude}, ${record.longitude}`
          : 'Not provided',
        'Instability Reported',
        record.reportedInstability ? 'Yes' : 'No',
      ],
      [
        'Organization',
        settings?.organizationName || 'SiteScan Field Response',
        'Further Damage Risk',
        record.riskOfFurtherDamage,
      ],
      [
        'Field Inspector',
        settings?.inspectorName || 'Not specified',
        'Trapped / Injured',
        record.reportedTrappedOrInjured ? 'YES — Immediate Flag' : 'No',
      ],
    ],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;

  // Photo thumbnail if valid data URL
  if (
    record.imageDataUrl &&
    (record.imageDataUrl.startsWith('data:image/jpeg') ||
      record.imageDataUrl.startsWith('data:image/png'))
  ) {
    if (y > 540) {
      doc.addPage();
      y = 44;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 43, 69);
    doc.text('Analyzed Building Photograph', margin, y);
    y += 10;
    try {
      const format = record.imageDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(record.imageDataUrl, format, margin, y, 220, 150, undefined, 'FAST');
      // Place AI Summary alongside image
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('Visual Assessment Summary', margin + 236, y + 14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      const summaryLines = doc.splitTextToSize(
        record.analysis.summary,
        pageWidth - margin * 2 - 236
      );
      doc.text(summaryLines, margin + 236, y + 30);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(20, 43, 69);
      doc.text('Recommended Next Step', margin + 236, y + 98);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      const recLines = doc.splitTextToSize(
        record.analysis.recommendedAction,
        pageWidth - margin * 2 - 236
      );
      doc.text(recLines, margin + 236, y + 112);

      y += 168;
    } catch {
      y += 8;
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 43, 69);
    doc.text('Visual Assessment Summary', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const summaryLines = doc.splitTextToSize(record.analysis.summary, pageWidth - margin * 2);
    doc.text(summaryLines, margin, y);
    y += summaryLines.length * 13 + 14;
  }

  // Visible Indicators table
  if (y > 600) {
    doc.addPage();
    y = 44;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 43, 69);
  doc.text('Visible Damage Indicators', margin, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Indicator', 'Observed', 'Severity', 'Image Evidence']],
    body: record.analysis.visibleIndicators.map((ind) => [
      ind.label,
      ind.present ? 'Yes' : 'No',
      ind.severity,
      ind.evidence,
    ]),
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [20, 43, 69] },
    headStyles: { fillColor: [20, 43, 69], textColor: [255, 255, 255] },
    columnStyles: {
      0: { cellWidth: 130, fontStyle: 'bold' },
      1: { cellWidth: 55 },
      2: { cellWidth: 65 },
    },
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;

  const writeBulletSection = (title: string, items: string[]) => {
    if (!items.length) return;
    if (y > 700) {
      doc.addPage();
      y = 44;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 43, 69);
    doc.text(title, margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(45, 60, 78);
    for (const item of items) {
      const lines = doc.splitTextToSize(`• ${item}`, pageWidth - margin * 2 - 8);
      if (y + lines.length * 12 > 760) {
        doc.addPage();
        y = 44;
      }
      doc.text(lines, margin + 4, y);
      y += lines.length * 12 + 3;
    }
    y += 10;
  };

  writeBulletSection('Transparent Priority Assignment Reasons', record.priority.reasons);
  writeBulletSection('Visible Damage Observations', record.analysis.observations);
  writeBulletSection('Supporting Image Evidence', record.analysis.imageEvidence);
  writeBulletSection('Limitations of Photo-Only Screening', record.analysis.limitations);
  writeBulletSection('Data Sources & Attribution', [
    `Visual screening model: ${record.modelLabel} (preliminary AI observations only)`,
    'Emergency priority rules: SiteScan transparent deterministic triage engine',
    'Geospatial & monitoring references: OpenStreetMap / Leaflet, USGS, NASA EONET, GDACS, Open-Meteo (where linked)',
  ]);

  // Safety Disclaimer footer box
  if (y > 700) {
    doc.addPage();
    y = 44;
  }
  const discLines = doc.splitTextToSize(SAFETY_DISCLAIMER, pageWidth - margin * 2 - 20);
  const discHeight = discLines.length * 12 + 28;
  doc.setFillColor(244, 247, 250);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, pageWidth - margin * 2, discHeight, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(20, 43, 69);
  doc.text('IMPORTANT SAFETY DISCLAIMER', margin + 10, y + 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(discLines, margin + 10, y + 28);

  const safeId = record.buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`SiteScan_${record.reportId}_${safeId}.pdf`);
}
