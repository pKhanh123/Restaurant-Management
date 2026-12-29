import { Platform } from 'react-native';

export async function downloadFile(blob: Blob, fileName: string, mimeType: string) {
  if (!/^[a-zA-Z0-9_.-]+$/.test(fileName)) throw new Error('Tên tệp không hợp lệ.');
  if (Platform.OS === 'web') {
    const url = window.URL.createObjectURL(blob);
    try {
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName;
      document.body.appendChild(anchor); anchor.click(); document.body.removeChild(anchor);
    } finally { window.URL.revokeObjectURL(url); }
    return;
  }
  const [files, sharing] = await Promise.all([import('expo-file-system/legacy'), import('expo-sharing')]);
  if (!files.cacheDirectory) throw new Error('Không có thư mục tạm để lưu tệp.');
  if (!await sharing.isAvailableAsync()) throw new Error('Thiết bị chưa hỗ trợ chia sẻ tệp.');
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader(); reader.onerror = () => reject(new Error('Không đọc được tệp tải về.'));
    reader.onload = () => {
      const value = reader.result;
      if (typeof value !== 'string' || !value.includes(',')) reject(new Error('Nội dung tệp không hợp lệ.'));
      else resolve(value.slice(value.indexOf(',') + 1));
    };
    reader.readAsDataURL(blob);
  });
  const uri = files.cacheDirectory + fileName;
  try {
    await files.writeAsStringAsync(uri, base64, { encoding: files.EncodingType.Base64 });
    await sharing.shareAsync(uri, { mimeType, dialogTitle: `Chia sẻ ${fileName}` });
  } finally { await files.deleteAsync(uri, { idempotent: true }); }
}
