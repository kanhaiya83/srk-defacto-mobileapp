import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Characters a file name cannot hold on some phone or computer. */
const safeName = (name: string) => name.replace(/[^\w. -]+/g, '-');

/** Opens the share sheet, from which the file can be saved, mailed or sent on WhatsApp. */
export async function saveFile(name: string, content: Uint8Array | string, mimeType: string) {
  const file = new File(Paths.cache, safeName(name));
  file.create({ overwrite: true });
  file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}
