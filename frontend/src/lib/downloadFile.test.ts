import { afterEach, describe, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({write:vi.fn(),remove:vi.fn(),share:vi.fn(),available:vi.fn()}));
vi.mock('react-native',()=>({Platform:{OS:'android'}}));
vi.mock('expo-file-system/legacy',()=>({cacheDirectory:'file:///cache/',EncodingType:{Base64:'base64'},writeAsStringAsync:mocks.write,deleteAsync:mocks.remove}));
vi.mock('expo-sharing',()=>({isAvailableAsync:mocks.available,shareAsync:mocks.share}));
import { downloadFile } from './downloadFile';
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();});
describe('native file export',()=>{
  it('writes bytes, shares the actual file and cleans the private cache',async()=>{
    mocks.available.mockResolvedValue(true);
    vi.stubGlobal('FileReader',class {result='data:text/csv;base64,YWJj';onload=()=>{};readAsDataURL(){this.onload();}});
    await downloadFile(new Blob(['abc']),'report.csv','text/csv');
    expect(mocks.write).toHaveBeenCalledWith('file:///cache/report.csv','YWJj',{encoding:'base64'});
    expect(mocks.share).toHaveBeenCalledWith('file:///cache/report.csv',expect.objectContaining({mimeType:'text/csv'}));
    expect(mocks.remove).toHaveBeenCalledWith('file:///cache/report.csv',{idempotent:true});
  });
  it('rejects unsupported sharing and unsafe names without writing files',async()=>{
    mocks.available.mockResolvedValue(false);
    await expect(downloadFile(new Blob(), '../report.csv','text/csv')).rejects.toThrow('Tên tệp');
    await expect(downloadFile(new Blob(), 'report.csv','text/csv')).rejects.toThrow('chia sẻ');
    expect(mocks.write).not.toHaveBeenCalled();
  });
  it('cleans the file when sharing fails and reports the failure',async()=>{
    mocks.available.mockResolvedValue(true);mocks.share.mockRejectedValueOnce(new Error('Share failed'));
    vi.stubGlobal('FileReader',class {result='data:text/csv;base64,YWJj';onload=()=>{};readAsDataURL(){this.onload();}});
    await expect(downloadFile(new Blob(['abc']),'report.csv','text/csv')).rejects.toThrow('Share failed');
    expect(mocks.remove).toHaveBeenCalledOnce();
  });
});
