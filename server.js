const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs-extra');

const app = express();
const PORT = process.env.PORT || 3001;

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 请求日志中间件
app.use((req, res, next) => {
  const start = Date.now();
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  
  // 记录响应完成
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} - ${res.statusCode} (${duration}ms)`);
  });
  
  next();
});

// 静态文件目录
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const DATA_DIR = path.join(__dirname, 'data');

// 确保目录存在
fs.ensureDirSync(UPLOADS_DIR);
fs.ensureDirSync(DATA_DIR);

// 配置multer用于文件上传
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    // 生成唯一文件名：时间戳 + 原始扩展名
    const ext = path.extname(file.originalname);
    const filename = `img_${Date.now()}${ext}`;
    cb(null, filename);
  }
});

const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB限制
  },
  fileFilter: (req, file, cb) => {
    // 只允许图片文件
    const allowedTypes = /jpeg|jpg|png|gif|webp/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (extname && mimetype) {
      return cb(null, true);
    } else {
      cb(new Error('只允许上传图片文件！'));
    }
  }
});

// 静态文件服务（用于访问上传的图片）
app.use('/uploads', express.static(UPLOADS_DIR));

// 首页路由 - 返回index.html
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/index.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// 健康检查接口
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    message: 'NetMap服务器运行正常',
    timestamp: new Date().toISOString()
  });
});

// 图片上传接口
app.post('/api/images/upload', upload.single('image'), (req, res) => {
  try {
    console.log('收到图片上传请求');
    
    if (!req.file) {
      console.error('图片上传失败: 没有选择文件');
      return res.status(400).json({
        success: false,
        message: '没有选择文件'
      });
    }
    
    console.log('上传的文件信息:', {
      filename: req.file.filename,
      originalname: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype,
      destination: req.file.destination,
      path: req.file.path
    });
    
    // 返回文件信息
    const responseData = {
      success: true,
      message: '图片上传成功',
      data: {
        id: req.file.filename,
        filename: req.file.filename,
        originalname: req.file.originalname,
        size: req.file.size,
        mimetype: req.file.mimetype,
        url: `/uploads/${req.file.filename}`
      }
    };
    
    console.log('图片上传成功，返回数据:', responseData);
    res.json(responseData);
  } catch (error) {
    console.error('图片上传失败:', error);
    console.error('图片上传失败详情:', {
      message: error.message,
      stack: error.stack
    });
    res.status(500).json({
      success: false,
      message: '图片上传失败',
      error: error.message
    });
  }
});

// 图片删除接口
app.delete('/api/images/:imageId', (req, res) => {
  try {
    const imageId = req.params.imageId;
    console.log('收到图片删除请求，imageId:', imageId);
    
    const filePath = path.join(UPLOADS_DIR, imageId);
    console.log('图片文件路径:', filePath);
    
    // 检查文件是否存在
    if (!fs.existsSync(filePath)) {
      console.error('图片删除失败: 图片不存在，路径:', filePath);
      return res.status(404).json({
        success: false,
        message: '图片不存在'
      });
    }
    
    console.log('图片存在，准备删除');
    
    // 删除文件
    fs.unlinkSync(filePath);
    
    console.log('图片删除成功，imageId:', imageId);
    
    res.json({
      success: true,
      message: '图片删除成功'
    });
  } catch (error) {
    console.error('图片删除失败:', error);
    console.error('图片删除失败详情:', {
      message: error.message,
      stack: error.stack
    });
    res.status(500).json({
      success: false,
      message: '图片删除失败',
      error: error.message
    });
  }
});

// 获取图片列表接口
app.get('/api/images', (req, res) => {
  try {
    const files = fs.readdirSync(UPLOADS_DIR);
    
    const images = files.map(filename => {
      const filePath = path.join(UPLOADS_DIR, filename);
      const stats = fs.statSync(filePath);
      
      return {
        id: filename,
        filename: filename,
        size: stats.size,
        created: stats.birthtime,
        url: `/uploads/${filename}`
      };
    });
    
    res.json({
      success: true,
      data: images
    });
  } catch (error) {
    console.error('获取图片列表失败:', error);
    res.status(500).json({
      success: false,
      message: '获取图片列表失败',
      error: error.message
    });
  }
});

// 清理文件名，移除特殊字符
function sanitizeFilename(name) {
  if (!name) return 'default';
  // 移除文件系统不允许的字符
  let sanitized = name.replace(/[<>:"/\\|?*]/g, '_');
  // 移除控制字符
  sanitized = sanitized.replace(/[\x00-\x1F\x7F]/g, '');
  // 限制长度
  sanitized = sanitized.trim().substring(0, 50);
  // 如果清理后为空，使用默认值
  return sanitized || 'default';
}

// 数据保存接口（保存图谱数据）
app.post('/api/data/save', (req, res) => {
  try {
    console.log('收到数据保存请求');
    console.log('请求体:', JSON.stringify(req.body, null, 2).substring(0, 500) + '...');
    
    const { nodes, edges, name = 'default' } = req.body;
    
    if (!nodes || !edges) {
      console.error('数据保存失败: 缺少必要的数据');
      return res.status(400).json({
        success: false,
        message: '缺少必要的数据'
      });
    }
    
    if (!Array.isArray(nodes)) {
      console.error('数据保存失败: nodes 不是数组');
      return res.status(400).json({
        success: false,
        message: '数据格式错误: nodes 必须是数组'
      });
    }
    
    if (!Array.isArray(edges)) {
      console.error('数据保存失败: edges 不是数组');
      return res.status(400).json({
        success: false,
        message: '数据格式错误: edges 必须是数组'
      });
    }
    
    // 清理文件名
    const sanitizedName = sanitizeFilename(name);
    console.log(`原始名称: "${name}", 清理后: "${sanitizedName}"`);
    
    // 构建保存的数据
    const dataToSave = {
      name: name,
      nodes: nodes,
      edges: edges,
      savedAt: new Date().toISOString()
    };
    
    // 测试 JSON 序列化
    let jsonData;
    try {
      jsonData = JSON.stringify(dataToSave, null, 2);
      console.log(`数据序列化成功，大小: ${jsonData.length} 字节`);
    } catch (serializeError) {
      console.error('数据序列化失败:', serializeError);
      return res.status(500).json({
        success: false,
        message: '数据序列化失败',
        error: serializeError.message
      });
    }
    
    // 保存到文件
    const filename = `${sanitizedName}_${Date.now()}.json`;
    const filePath = path.join(DATA_DIR, filename);
    
    console.log(`准备保存文件: ${filePath}`);
    
    // 确保数据目录存在
    fs.ensureDirSync(DATA_DIR);
    
    // 写入文件
    fs.writeFileSync(filePath, jsonData, 'utf8');
    
    console.log(`文件保存成功: ${filePath}`);
    
    res.json({
      success: true,
      message: '数据保存成功',
      data: {
        filename: filename,
        savedAt: dataToSave.savedAt
      }
    });
  } catch (error) {
    console.error('数据保存失败:', error);
    console.error('数据保存失败详情:', {
      message: error.message,
      stack: error.stack
    });
    res.status(500).json({
      success: false,
      message: '数据保存失败',
      error: error.message
    });
  }
});

// 数据加载接口
app.get('/api/data/:filename', (req, res) => {
  try {
    const filename = req.params.filename;
    const filePath = path.join(DATA_DIR, filename);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        message: '数据文件不存在'
      });
    }
    
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    
    res.json({
      success: true,
      data: data
    });
  } catch (error) {
    console.error('数据加载失败:', error);
    res.status(500).json({
      success: false,
      message: '数据加载失败',
      error: error.message
    });
  }
});

// 获取数据列表接口
app.get('/api/data', (req, res) => {
  try {
    const files = fs.readdirSync(DATA_DIR);
    
    const dataList = files
      .filter(file => file.endsWith('.json'))
      .map(filename => {
        const filePath = path.join(DATA_DIR, filename);
        const stats = fs.statSync(filePath);
        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        
        return {
          filename: filename,
          name: data.name || filename,
          savedAt: data.savedAt || stats.birthtime,
          nodeCount: data.nodes?.length || 0,
          edgeCount: data.edges?.length || 0
        };
      })
      .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
    
    res.json({
      success: true,
      data: dataList
    });
  } catch (error) {
    console.error('获取数据列表失败:', error);
    res.status(500).json({
      success: false,
      message: '获取数据列表失败',
      error: error.message
    });
  }
});

// 错误处理中间件
app.use((error, req, res, next) => {
  console.error('服务器错误:', error);
  console.error('服务器错误详情:', {
    message: error.message,
    stack: error.stack,
    request: {
      method: req.method,
      url: req.url,
      headers: req.headers
    }
  });
  
  if (error instanceof multer.MulterError) {
    console.error('Multer 错误:', error.code);
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: '文件大小超过限制（最大10MB）'
      });
    }
  }
  
  res.status(500).json({
    success: false,
    message: '服务器内部错误',
    error: error.message
  });
});

// 404处理
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: '接口不存在'
  });
});

// 启动服务器
app.listen(PORT, () => {
  console.log('========================================');
  console.log('  NetMap 服务器已启动');
  console.log('========================================');
  console.log(`  主页地址: http://localhost:${PORT}`);
  console.log(`  API地址:  http://localhost:${PORT}/api`);
  console.log(`  图片目录: ${UPLOADS_DIR}`);
  console.log(`  数据目录: ${DATA_DIR}`);
  console.log('========================================');
  console.log('  可用接口:');
  console.log('  - GET  /                      - 首页');
  console.log('  - GET  /index.html            - 主页');
  console.log('  - GET  /api/health           - 健康检查');
  console.log('  - POST /api/images/upload    - 图片上传');
  console.log('  - DELETE /api/images/:id     - 图片删除');
  console.log('  - GET  /api/images           - 图片列表');
  console.log('  - POST /api/data/save        - 数据保存');
  console.log('  - GET  /api/data/:filename   - 数据加载');
  console.log('  - GET  /api/data             - 数据列表');
  console.log('========================================');
});
