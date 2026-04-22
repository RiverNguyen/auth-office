/**
 * Tiện ích xử lý ảnh chữ ký (Frontend Pixel Filtering)
 */

export const processSignatureBackground = (file: File, threshold = 240): Promise<Blob> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    reject(new Error('Could not get canvas context'));
                    return;
                }
                ctx.drawImage(img, 0, 0);
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const data = imageData.data;
                let count = 0;
                
                // Duyệt qua từng pixel (mỗi pixel chiếm 4 bytes: R, G, B, A)
                for (let i = 0; i < data.length; i += 4) {
                    const r = data[i];
                    const g = data[i + 1];
                    const b = data[i + 2];
                    
                    // Nếu màu sắc vượt ngưỡng (gần trắng), chuyển Alpha về 0 (trong suốt)
                    if (r > threshold && g > threshold && b > threshold) {
                        data[i + 3] = 0;
                        count++;
                    }
                }
                
                // eslint-disable-next-line no-console
                console.log(`[imageUtils] Đã lọc ${count} điểm ảnh màu trắng sang trong suốt.`);
                
                ctx.putImageData(imageData, 0, 0);
                canvas.toBlob((blob) => {
                    if (blob) resolve(blob);
                    else reject(new Error('Không thể xuất Blob từ Canvas'));
                }, 'image/png');
            };
            img.onerror = () => reject(new Error('Lỗi tải ảnh vào Image object'));
            img.src = e.target?.result as string;
        };
        reader.onerror = () => reject(new Error('Lỗi đọc tệp File'));
        reader.readAsDataURL(file);
    });
};
