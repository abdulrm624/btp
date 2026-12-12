import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { StorageAccessFramework, writeAsStringAsync } from 'expo-file-system/legacy';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

export async function exportChartCsv(csv: string, checkAccess: () => Promise<void>) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = 'CognitiveAid-graphs-' + stamp + '.csv';
  const content = '\uFEFF' + csv;
  if (Platform.OS === 'android') {
    const directory = await StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!directory.granted) return;
    await checkAccess();
    const uri = await StorageAccessFramework.createFileAsync(directory.directoryUri, filename.slice(0, -4), 'text/csv');
    await writeAsStringAsync(uri, content);
    return filename;
  }
  if (Platform.OS === 'web') {
    await checkAccess();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return filename;
  }
  if (!await isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
  await checkAccess();
  const file = new File(Paths.cache, filename);
  file.create();
  await file.write(content);
  await shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
}

