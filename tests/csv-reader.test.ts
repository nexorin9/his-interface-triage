import * as fs from 'fs';
import * as path from 'path';
import { readErrorLogCSV, readErrorLogCSVSync } from '../src/lib/csv-reader';

const TEST_DATA_DIR = path.join(__dirname, 'test-data');

beforeAll(() => {
  // 创建测试数据目录
  if (!fs.existsSync(TEST_DATA_DIR)) {
    fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
  }
});

afterAll(() => {
  // 清理测试数据目录
  if (fs.existsSync(TEST_DATA_DIR)) {
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  }
});

describe('csv-reader', () => {
  describe('readErrorLogCSVSync', () => {
    it('正常解析包含所有必填字段的 CSV', () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system,http_status
AUTH_001,认证令牌过期,ADT_A01接口,2024-01-15 10:30:00,HIS系统,401
NET_TIMEOUT,连接超时,ORM_O01接口,2024-01-15 11:00:00,HIS系统,504`;

      const csvPath = path.join(TEST_DATA_DIR, 'valid.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = readErrorLogCSVSync(csvPath);

      expect(result.entries).toHaveLength(2);
      expect(result.errors).toHaveLength(0);
      expect(result.entries[0].error_code).toBe('AUTH_001');
      expect(result.entries[0].message).toBe('认证令牌过期');
      expect(result.entries[0].interface_name).toBe('ADT_A01接口');
      expect(result.entries[0].source_system).toBe('HIS系统');
      expect(result.entries[0].http_status).toBe('401');
    });

    it('支持可选的 http_status 字段', () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system
HL7_002,HL7消息格式错误,ORU_R01接口,2024-01-15 12:00:00,LIS系统`;

      const csvPath = path.join(TEST_DATA_DIR, 'no-http-status.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = readErrorLogCSVSync(csvPath);

      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].http_status).toBeUndefined();
    });

    it('解析 Unix 时间戳（秒）', () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system
AUTH_001,认证失败,ADT接口,1705312200,HIS`;

      const csvPath = path.join(TEST_DATA_DIR, 'unix-timestamp.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = readErrorLogCSVSync(csvPath);

      expect(result.entries).toHaveLength(1);
      // 1705312200 秒 = 2024-01-15T09:50:00.000Z (UTC)
      expect(result.entries[0].timestamp).toBe('2024-01-15T09:50:00.000Z');
    });

    it('解析 Unix 时间戳（毫秒）', () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system
AUTH_001,认证失败,ADT接口,1705312200000,HIS`;

      const csvPath = path.join(TEST_DATA_DIR, 'unix-timestamp-ms.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = readErrorLogCSVSync(csvPath);

      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].timestamp).toBe('2024-01-15T09:50:00.000Z');
    });

    it('解析 ISO 格式时间戳', () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system
AUTH_001,认证失败,ADT接口,2024-01-15T10:30:00.000Z,HIS`;

      const csvPath = path.join(TEST_DATA_DIR, 'iso-timestamp.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = readErrorLogCSVSync(csvPath);

      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].timestamp).toBe('2024-01-15T10:30:00.000Z');
    });

    it('缺少必填字段时跳过该记录并产生警告', () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system
AUTH_001,认证失败,ADT接口,2024-01-15,HIS
,缺少错误码,ADT接口,2024-01-15,HIS
AUTH_003,认证失败,,2024-01-15,HIS`;

      const csvPath = path.join(TEST_DATA_DIR, 'missing-fields.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = readErrorLogCSVSync(csvPath);

      expect(result.entries).toHaveLength(1);
      expect(result.warnings.length).toBeGreaterThan(0);
      expect(result.warnings.some(w => w.includes('缺少必填字段'))).toBe(true);
    });

    it('缺少所有必填字段时返回空列表和错误', () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system
,,,,
,,,,`;

      const csvPath = path.join(TEST_DATA_DIR, 'all-missing.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = readErrorLogCSVSync(csvPath);

      expect(result.entries).toHaveLength(0);
      expect(result.errors.some(e => e.includes('没有有效的错误日志记录'))).toBe(true);
    });

    it('空 CSV 文件抛出错误', () => {
      const csvPath = path.join(TEST_DATA_DIR, 'empty.csv');
      fs.writeFileSync(csvPath, '', 'utf-8');

      expect(() => readErrorLogCSVSync(csvPath)).toThrow('CSV 文件为空');
    });

    it('不存在的文件抛出错误', () => {
      expect(() => readErrorLogCSVSync('/non/existent/file.csv')).toThrow('CSV 文件不存在');
    });

    it('自动过滤空白行', () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system
AUTH_001,认证失败,ADT接口,2024-01-15,HIS

AUTH_002,Token无效,ADT接口,2024-01-15,HIS

`;

      const csvPath = path.join(TEST_DATA_DIR, 'blank-lines.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = readErrorLogCSVSync(csvPath);

      expect(result.entries).toHaveLength(2);
    });

    it('自动 trim 字段值', () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system
  AUTH_001  ,  认证失败  ,  ADT接口  ,  2024-01-15  ,  HIS系统  `;

      const csvPath = path.join(TEST_DATA_DIR, 'trim-spaces.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = readErrorLogCSVSync(csvPath);

      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].error_code).toBe('AUTH_001');
      expect(result.entries[0].message).toBe('认证失败');
      expect(result.entries[0].interface_name).toBe('ADT接口');
    });
  });

  describe('readErrorLogCSV (async)', () => {
    it('异步解析正常 CSV', async () => {
      const csvContent = `error_code,message,interface_name,timestamp,source_system
NET_001,网络不可达,SIU_S12接口,2024-01-15 14:00:00,HIS系统`;

      const csvPath = path.join(TEST_DATA_DIR, 'async-valid.csv');
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const result = await readErrorLogCSV(csvPath);

      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].error_code).toBe('NET_001');
    });

    it('不存在的文件返回 rejected', async () => {
      await expect(readErrorLogCSV('/non/existent/file.csv')).rejects.toThrow('CSV 文件不存在');
    });
  });
});
