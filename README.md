<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/45ee6a64-f663-4af6-b1a7-5733ac8dc349

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Dữ liệu vệ tinh (SST và chlorophyll-a)

Ứng dụng tải hai sản phẩm vệ tinh miễn phí, không cần API key, từ máy chủ ERDDAP công khai của NOAA CoastWatch (`coastwatch.pfeg.noaa.gov`):

| Biến | Dataset ERDDAP | Ghi chú |
| --- | --- | --- |
| SST | `jplMURSST41` (NASA JPL MUR v4.1) | Phân tích gộp nhiều vệ tinh, không có khoảng trống do mây. Lấy mẫu mỗi 0,05° (~5,5 km). |
| Chlorophyll-a | `nesdisVHNnoaaSNPPnoaa20NRTchlaGapfilledDaily` (VIIRS S-NPP + NOAA-20) | Bản gần thời gian thực, đã lấp khoảng trống do mây bằng DINEOF, ~9 km. Giá trị dưới mây là giá trị **tái dựng thống kê**, không phải đo trực tiếp. Độ trễ thường vài ngày. |

**Cách dùng trong điểm số** (khi bật "Chấm điểm bằng SST và chlorophyll vệ tinh"):

- SST của ô = trung bình các điểm ảnh vệ tinh trong ô.
- Front nhiệt = phân vị 90 của gradient SST tính ở độ phân giải gốc của vệ tinh, nên front hẹp không bị làm trơn bởi lưới 0,5°.
- Chlorophyll-a = trung bình nhân các điểm ảnh trong ô, chấm điểm theo thang log và theo dải ưa thích của nhóm loài (`getChlorophyllRange` trong `src/lib/pfzEngine.ts`; đây là giá trị khởi điểm theo kinh nghiệm, chưa hiệu chỉnh bằng dữ liệu đánh bắt).
- Trọng số: SST 25% · front 25% · chlorophyll 25% · dòng chảy 15% · an toàn 10%. Ô không có chlorophyll (sát bờ, bị che) quay về 40/30/20/10 của mô hình.
- Dòng chảy, sóng và mặt nạ đất/biển vẫn lấy từ Open-Meteo. Ảnh vệ tinh là ngày mới nhất có sẵn và giữ nguyên ở mọi khung giờ dự báo.
- Phần so sánh với nhật ký khai thác vẫn dùng dữ liệu mô hình, vì nhật ký là dữ liệu quá khứ và không khớp với ảnh vệ tinh của hôm nay.

Có thể bật lớp bản đồ "Chlorophyll-a vệ tinh" và "Nhiệt độ mặt biển vệ tinh" để xem từng điểm ảnh thật.

### Cấu hình và lỗi CORS

- `npm run dev` / `npm run preview` gọi qua proxy cùng nguồn `/erddap` (xem `vite.config.ts`), nên không dính CORS.
- Bản production gọi thẳng NOAA. Nếu trình duyệt báo lỗi CORS (ứng dụng hiện thông báo "trình duyệt chặn truy cập chéo nguồn" và tự dùng dữ liệu mô hình), hãy đặt `VITE_ERDDAP_BASE=/erddap` và chuyển tiếp đường dẫn này tới NOAA bằng reverse proxy của bạn:

```nginx
location /erddap/ {
  proxy_pass https://coastwatch.pfeg.noaa.gov/erddap/;
  proxy_ssl_server_name on;
}
```

```js
// Cloudflare Worker (gắn vào route /erddap/*)
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/erddap/griddap/')) return new Response('Not found', { status: 404 });
    const upstream = await fetch('https://coastwatch.pfeg.noaa.gov' + url.pathname + url.search);
    const res = new Response(upstream.body, upstream);
    res.headers.set('Access-Control-Allow-Origin', '*');
    return res;
  },
};
```

Các biến `VITE_ERDDAP_BASE`, `VITE_ERDDAP_SST_DATASET`, `VITE_ERDDAP_CHL_DATASET` được mô tả trong `.env.example`.

### Kiểm thử

`npm test` chạy toàn bộ test (`tsx --test`). Phần vệ tinh có test ở `src/lib/satelliteGrid.test.ts`, `src/lib/satelliteRaster.test.ts`, `src/lib/pfzEngine.satellite.test.ts` và `src/services/satelliteApi.test.ts`.
