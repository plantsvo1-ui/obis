import {DEFAULT_CHL_DATASET, DEFAULT_SST_DATASET} from '../services/satelliteApi';

export function DataSourcesView() {
  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 px-6 py-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="border-b border-slate-200 pb-4">
          <h1 className="text-xl font-semibold text-slate-900">Nguồn dữ liệu hải dương &amp; phương pháp chấm điểm</h1>
          <p className="mt-1 text-sm text-slate-600">
            Ứng dụng kết hợp dữ liệu dự báo mô hình miễn phí từ Open-Meteo Marine, ảnh vệ tinh từ NOAA CoastWatch ERDDAP và dữ liệu đa dạng sinh học đại dương OBIS.
          </p>
        </div>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">1. Bộ dữ liệu vệ tinh NOAA CoastWatch ERDDAP</h2>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Biến số</th>
                  <th className="px-4 py-2.5 font-semibold">Dataset ID</th>
                  <th className="px-4 py-2.5 font-semibold">Ghi chú kỹ thuật</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-4 py-3 font-medium text-slate-900">SST</td>
                  <td className="px-4 py-3 font-mono text-sky-900">{DEFAULT_SST_DATASET}</td>
                  <td className="px-4 py-3 text-slate-600">
                    NASA JPL MUR v4.1 gộp nhiều vệ tinh, lấy mẫu mỗi 0,05° (~5,5 km), không bị trống do mây.
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-slate-900">Chlorophyll-a</td>
                  <td className="px-4 py-3 font-mono text-sky-900">{DEFAULT_CHL_DATASET}</td>
                  <td className="px-4 py-3 text-slate-600">
                    VIIRS S-NPP + NOAA-20 gần thời gian thực (~9 km), lấp khoảng trống mây bằng DINEOF (giá trị tái dựng thống kê).
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-2 border-t border-slate-200 pt-5">
          <h2 className="text-sm font-semibold text-slate-900">2. Công thức tính điểm vùng ngư trường (PFZ)</h2>
          <ul className="space-y-2 text-sm text-slate-700 leading-relaxed list-disc pl-5">
            <li>
              <strong>Chế độ vệ tinh</strong> (khi ô có dữ liệu chlorophyll): SST <span className="font-mono text-xs">25%</span> · Mặt trận nhiệt phân vị 90 <span className="font-mono text-xs">25%</span> · Chlorophyll-a thang log <span className="font-mono text-xs">25%</span> · Dòng chảy <span className="font-mono text-xs">15%</span> · An toàn sóng <span className="font-mono text-xs">10%</span>.
            </li>
            <li>
              <strong>Khi thiếu dữ liệu Chlorophyll-a vệ tinh</strong>: tự động phân bổ lại trọng số theo tỷ lệ giữa các biến động lực khả dụng — SST <span className="font-mono text-xs">33,3%</span> · Mặt trận nhiệt <span className="font-mono text-xs">33,3%</span> · Dòng chảy <span className="font-mono text-xs">20%</span> · An toàn sóng <span className="font-mono text-xs">13,3%</span> (tổng đúng 100%, không điền hằng số giả).
            </li>
            <li>
              Dòng hải lưu, độ cao sóng và mặt nạ đất/biển được lấy từ <strong>Open-Meteo Marine API</strong> cho khung dự báo 72 giờ.
            </li>
            <li>
              Điểm ghi nhận sinh học cá biển được truy vấn trực tiếp từ hệ thống <strong>OBIS v3</strong> trong vùng biển Nam Trung Bộ – Vũng Tàu.
            </li>
          </ul>
        </section>

        <section className="space-y-2 border-t border-slate-200 pt-5">
          <h2 className="text-sm font-semibold text-slate-900">3. Bản đồ nền &amp; nhãn địa danh tiếng Việt</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Bản đồ nền sử dụng dịch vụ miễn phí, không cần khóa API <strong>Esri World Ocean Base</strong> (<span className="font-mono text-xs">ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{'{z}/{y}/{x}'}</span>) hiển thị đường bờ và độ sâu địa hình đáy biển (bathymetry). Ghi công: <strong>Bản đồ nền: Leaflet | © Esri, Garmin, GEBCO, NOAA NGDC</strong>. Không tải lớp nhãn nước ngoài; toàn bộ địa danh ven biển và quần đảo hiển thị bằng tiếng Việt.
          </p>
        </section>

        <section className="space-y-2 border-t border-slate-200 pt-5">
          <h2 className="text-sm font-semibold text-slate-900">4. Lưu ý triển khai CORS cho ERDDAP</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Trong môi trường phát triển, Vite tự động chuyển tiếp đường dẫn <span className="font-mono text-xs">/erddap</span> tới <span className="font-mono text-xs">coastwatch.pfeg.noaa.gov</span>. Với bản production, nếu trình duyệt chặn CORS, hãy đặt biến <span className="font-mono text-xs">VITE_ERDDAP_BASE=/erddap</span> và cấu hình reverse proxy (Nginx hoặc Cloudflare Worker).
          </p>
        </section>
      </div>
    </div>
  );
}
