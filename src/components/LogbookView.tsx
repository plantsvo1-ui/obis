import {type ChangeEvent, useMemo, useRef, useState} from 'react';
import {Download, Trash2, Upload} from 'lucide-react';
import {downloadLogbookTemplate, parseLogbookFile} from '../lib/excelUtils';
import {haversineKm} from '../lib/regions';
import {getScoreLabel} from '../lib/pfzEngine';
import type {LogbookComparisonRow, LogbookEntry, PfzCell} from '../types/ocean';

interface LogbookViewProps {
  entries: LogbookEntry[];
  onChangeEntries: (entries: LogbookEntry[]) => void;
  modelCells: PfzCell[];
}

export function LogbookView({entries, onChangeEntries, modelCells}: LogbookViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  const comparisonRows = useMemo<LogbookComparisonRow[]>(() => {
    return entries.map((entry) => {
      let nearest: PfzCell | null = null;
      let minDist = Number.POSITIVE_INFINITY;
      for (const cell of modelCells) {
        const d = haversineKm(entry.lat, entry.lon, cell.lat, cell.lon);
        if (d < minDist) {
          minDist = d;
          nearest = cell;
        }
      }

      return {
        ...entry,
        modelScore: nearest ? nearest.totalScore : null,
        sst: nearest ? nearest.sst : null,
        frontGradient: nearest ? nearest.frontGradient : null,
        waveHeight: nearest ? nearest.waveHeight : null,
        currentVelocity: nearest ? nearest.currentVelocity : null,
        distanceKm: nearest ? Number(minDist.toFixed(1)) : null,
      };
    });
  }, [entries, modelCells]);

  const avgScore = useMemo(() => {
    const scored = comparisonRows.filter((r) => r.modelScore !== null);
    if (scored.length === 0) return null;
    return Math.round(scored.reduce((s, r) => s + (r.modelScore ?? 0), 0) / scored.length);
  }, [comparisonRows]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const parsed = await parseLogbookFile(file);
      onChangeEntries(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đọc được tệp nhật ký.');
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 px-6 py-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">So sánh với nhật ký khai thác</h1>
            <p className="mt-1 text-sm text-slate-600">
              Tải lên tệp Excel hoặc CSV chứa tọa độ đánh bắt (<span className="font-mono text-xs">lat, lon, date, species, catch_kg</span>). Phần so sánh luôn dùng điểm mô hình Open-Meteo thay vì ảnh vệ tinh của hôm nay.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={downloadLogbookTemplate}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Tải mẫu Excel
            </button>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-900 px-3 py-2 text-xs font-medium text-white hover:bg-sky-800 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Nhập nhật ký
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleUpload}
              className="hidden"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {entries.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-10 text-center">
            <p className="text-sm font-medium text-slate-800">Chưa có dữ liệu nhật ký khai thác</p>
            <p className="mt-1 text-xs text-slate-500">
              Chọn &ldquo;Nhập nhật ký&rdquo; để đối chiếu điểm mô hình PFZ và hiển thị tọa độ lên bản đồ.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
              <div className="text-slate-600">
                <span className="font-mono tabular-nums font-semibold text-slate-900">{entries.length}</span> điểm khai thác
                <span className="mx-2 text-slate-300">·</span>
                Điểm mô hình trung bình:{' '}
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {avgScore !== null ? `${avgScore}/100 (${getScoreLabel(avgScore)})` : '—'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChangeEntries([])}
                className="inline-flex items-center gap-1.5 text-xs text-rose-700 hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa danh sách
              </button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Ngày</th>
                    <th className="px-4 py-2.5 font-semibold">Loài</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Sản lượng (kg)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Tọa độ</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Điểm mô hình</th>
                    <th className="px-4 py-2.5 font-semibold text-right">SST (°C)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Sóng (m)</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Cách ô (km)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comparisonRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700">{row.date}</td>
                      <td className="px-4 py-2.5 text-slate-900">{row.species}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {row.catchKg !== null ? row.catchKg.toLocaleString('vi-VN') : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {row.lat.toFixed(2)}, {row.lon.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {row.modelScore !== null ? `${row.modelScore} · ${getScoreLabel(row.modelScore)}` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {row.sst !== null ? row.sst.toFixed(1) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {row.waveHeight !== null ? row.waveHeight.toFixed(1) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {row.distanceKm !== null ? row.distanceKm.toFixed(1) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
