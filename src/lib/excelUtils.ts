import * as XLSX from 'xlsx';
import type {LogbookEntry, PfzCell} from '../types/ocean';
import {getScoreLabel} from './pfzEngine';

export function exportPfzToExcel(
  cells: PfzCell[],
  forecastTime: string,
  speciesName: string,
  useSatellite: boolean,
): void {
  const rows = cells.map((c) => ({
    'Vĩ độ (°N)': c.lat,
    'Kinh độ (°E)': c.lon,
    'Điểm PFZ': c.totalScore,
    'Đánh giá': getScoreLabel(c.totalScore),
    'SST (°C)': c.sst ?? '',
    'Nguồn SST': c.sstSource === 'satellite' ? 'Vệ tinh' : 'Mô hình',
    'Front nhiệt (°C/100km)': c.frontGradient,
    'Nguồn front': c.frontSource === 'satellite' ? 'Vệ tinh (P90)' : 'Mô hình',
    'Chlorophyll-a (mg/m³)': c.chlorophyll ?? '',
    'Dòng chảy (m/s)': c.currentVelocity ?? '',
    'Hướng dòng (°)': c.currentDirection ?? '',
    'Độ cao sóng (m)': c.waveHeight ?? '',
    'Chế độ trọng số': c.usedSatelliteWeights
      ? 'Vệ tinh (25/25/25/15/10)'
      : 'Phân bổ lại thiếu Chl-a (33,3/33,3/20/13,3)',
    'Nhóm loài': speciesName,
    'Thời điểm dự báo': forecastTime,
    'Bật vệ tinh': useSatellite ? 'Có' : 'Không',
  }));

  const sheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'PFZ');

  const stamp = forecastTime.replace(/[:T]/g, '-').slice(0, 16) || 'latest';
  XLSX.writeFile(workbook, `ngu-truong-tiem-nang-${stamp}.xlsx`);
}

export function downloadLogbookTemplate(): void {
  const template = [
    {date: '2026-03-15', lat: 10.85, lon: 108.95, species: 'Cá ngừ', catch_kg: 420, notes: 'Ví dụ cấu trúc cột — hãy thay bằng dữ liệu thật'},
  ];
  const sheet = XLSX.utils.json_to_sheet(template);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'NhatKy');
  XLSX.writeFile(workbook, 'mau-nhat-ky-khai-thac.xlsx');
}

function findColumn(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const found = keys.find((k) => k.trim().toLowerCase() === cand.toLowerCase());
    if (found !== undefined) return row[found];
  }
  return undefined;
}

export async function parseLogbookFile(file: File): Promise<LogbookEntry[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {type: 'array'});
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Tệp không có trang dữ liệu nào.');
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName], {
    defval: null,
  });

  const entries: LogbookEntry[] = [];
  rawRows.forEach((row, index) => {
    const lat = Number(findColumn(row, ['lat', 'latitude', 'vi do', 'vĩ độ', 'vi_do']));
    const lon = Number(findColumn(row, ['lon', 'lng', 'longitude', 'kinh do', 'kinh độ', 'kinh_do']));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return;

    const rawDate = findColumn(row, ['date', 'ngay', 'ngày', 'thoi gian', 'time']);
    const rawSpecies = findColumn(row, ['species', 'loai', 'loài', 'nhom loai']);
    const rawCatch = findColumn(row, ['catch_kg', 'catch', 'san luong', 'sản lượng', 'kg']);
    const rawNotes = findColumn(row, ['notes', 'note', 'ghi chu', 'ghi chú']);

    const parsedCatch = rawCatch !== null && rawCatch !== undefined && rawCatch !== '' ? Number(rawCatch) : null;

    entries.push({
      id: `log-${index}-${lat.toFixed(3)}-${lon.toFixed(3)}`,
      date: rawDate ? String(rawDate) : '—',
      lat,
      lon,
      species: rawSpecies ? String(rawSpecies) : 'Chưa ghi',
      catchKg: parsedCatch !== null && Number.isFinite(parsedCatch) ? parsedCatch : null,
      notes: rawNotes ? String(rawNotes) : undefined,
    });
  });

  if (entries.length === 0) {
    throw new Error('Không tìm thấy dòng hợp lệ có cột lat và lon trong tệp.');
  }

  return entries;
}
