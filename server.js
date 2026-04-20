const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs-extra');
const XLSX = require('xlsx');
const Papa = require('papaparse');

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

// 数据文件上传配置（用于导入CSV、Excel、JSON）
const dataStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const filename = `data_${Date.now()}${ext}`;
    cb(null, filename);
  }
});

const dataUpload = multer({ 
  storage: dataStorage,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB限制
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = /csv|xlsx|xls|json/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    
    if (extname) {
      return cb(null, true);
    } else {
      cb(new Error('只允许上传CSV、Excel或JSON文件！'));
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

// 解析上传的数据文件（用于预览）
app.post('/api/data/parse', dataUpload.single('file'), (req, res) => {
  try {
    console.log('收到数据文件解析请求');
    
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: '没有选择文件'
      });
    }
    
    const filePath = req.file.path;
    const ext = path.extname(req.file.originalname).toLowerCase();
    
    console.log('文件信息:', {
      filename: req.file.filename,
      originalname: req.file.originalname,
      size: req.file.size,
      ext: ext
    });
    
    let parsedData = null;
    let fileType = '';
    
    // 根据文件扩展名解析
    if (ext === '.json') {
      fileType = 'json';
      parsedData = parseJSONFile(filePath);
    } else if (ext === '.csv') {
      fileType = 'csv';
      parsedData = parseCSVFile(filePath);
    } else if (ext === '.xlsx' || ext === '.xls') {
      fileType = 'excel';
      parsedData = parseExcelFile(filePath);
    } else {
      // 尝试清理临时文件
      try { fs.unlinkSync(filePath); } catch (e) {}
      return res.status(400).json({
        success: false,
        message: '不支持的文件格式，仅支持 CSV、Excel、JSON'
      });
    }
    
    // 清理临时文件
    try { fs.unlinkSync(filePath); } catch (e) {}
    
    if (!parsedData.success) {
      return res.status(400).json({
        success: false,
        message: parsedData.message || '文件解析失败'
      });
    }
    
    res.json({
      success: true,
      data: {
        fileType: fileType,
        fileName: req.file.originalname,
        ...parsedData.data
      }
    });
    
  } catch (error) {
    console.error('解析文件失败:', error);
    res.status(500).json({
      success: false,
      message: '解析文件失败',
      error: error.message
    });
  }
});

// 解析 JSON 文件
function parseJSONFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const data = JSON.parse(content);
    
    // 检查是否是直接的节点边数组格式
    if (data.nodes && Array.isArray(data.nodes) && data.edges && Array.isArray(data.edges)) {
      // 标准格式：{ nodes: [], edges: [] }
      return {
        success: true,
        data: {
          format: 'standard',
          nodes: data.nodes.slice(0, 100), // 预览前100条
          edges: data.edges.slice(0, 100),
          totalNodes: data.nodes.length,
          totalEdges: data.edges.length
        }
      };
    } else if (Array.isArray(data)) {
      // 纯数组格式，需要判断是节点数组还是混合格式
      // 尝试识别节点和边
      const hasNodes = data.some(item => item.id && (item.label !== undefined || item.name !== undefined));
      const hasEdges = data.some(item => item.from && item.to);
      
      if (hasNodes && hasEdges) {
        // 混合格式，分离节点和边
        const nodes = data.filter(item => item.id && (item.label !== undefined || item.name !== undefined));
        const edges = data.filter(item => item.from && item.to);
        return {
          success: true,
          data: {
            format: 'mixed',
            nodes: nodes.slice(0, 100),
            edges: edges.slice(0, 100),
            totalNodes: nodes.length,
            totalEdges: edges.length
          }
        };
      } else if (hasNodes) {
        // 纯节点数组
        return {
          success: true,
          data: {
            format: 'nodes_only',
            nodes: data.slice(0, 100),
            edges: [],
            totalNodes: data.length,
            totalEdges: 0
          }
        };
      } else if (hasEdges) {
        // 纯边数组
        return {
          success: true,
          data: {
            format: 'edges_only',
            nodes: [],
            edges: data.slice(0, 100),
            totalNodes: 0,
            totalEdges: data.length
          }
        };
      }
    }
    
    // 无法识别的格式
    return {
      success: false,
      message: 'JSON 格式无法识别，请确保包含 nodes 和 edges 数组'
    };
    
  } catch (error) {
    console.error('解析 JSON 失败:', error);
    return {
      success: false,
      message: `JSON 解析失败: ${error.message}`
    };
  }
}

// 解析 CSV 文件
function parseCSVFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const result = Papa.parse(content, {
      header: true,
      skipEmptyLines: true
    });
    
    if (result.errors.length > 0) {
      return {
        success: false,
        message: `CSV 解析错误: ${result.errors[0].message}`
      };
    }
    
    const rows = result.data;
    const headers = result.meta.fields || [];
    
    // 分析列名，尝试自动识别
    const columnAnalysis = analyzeColumns(headers, rows);
    
    return {
      success: true,
      data: {
        format: 'tabular',
        headers: headers,
        rows: rows.slice(0, 100), // 预览前100行
        totalRows: rows.length,
        columnAnalysis: columnAnalysis
      }
    };
    
  } catch (error) {
    console.error('解析 CSV 失败:', error);
    return {
      success: false,
      message: `CSV 解析失败: ${error.message}`
    };
  }
}

// 解析 Excel 文件
function parseExcelFile(filePath) {
  try {
    const workbook = XLSX.readFile(filePath);
    const sheets = {};
    
    // 读取所有工作表
    workbook.SheetNames.forEach(sheetName => {
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
      
      if (jsonData.length > 0) {
        // 转换为带表头的格式
        const headers = jsonData[0] || [];
        const rows = jsonData.slice(1).map(row => {
          const obj = {};
          headers.forEach((header, index) => {
            obj[header] = row[index];
          });
          return obj;
        });
        
        // 过滤掉空行
        const validRows = rows.filter(row => {
          return Object.values(row).some(val => val !== null && val !== undefined && val !== '');
        });
        
        const columnAnalysis = analyzeColumns(headers, validRows);
        
        sheets[sheetName] = {
          headers: headers,
          rows: validRows.slice(0, 100),
          totalRows: validRows.length,
          columnAnalysis: columnAnalysis
        };
      }
    });
    
    return {
      success: true,
      data: {
        format: 'excel',
        sheets: sheets,
        sheetNames: workbook.SheetNames
      }
    };
    
  } catch (error) {
    console.error('解析 Excel 失败:', error);
    return {
      success: false,
      message: `Excel 解析失败: ${error.message}`
    };
  }
}

// 分析列，尝试识别可能的节点/边属性
function analyzeColumns(headers, rows) {
  const analysis = {
    possibleNodeIdColumns: [],
    possibleNodeLabelColumns: [],
    possibleFromColumns: [],
    possibleToColumns: [],
    possibleEdgeLabelColumns: [],
    possibleColorColumns: [],
    possibleRadiusColumns: [],
    sampleValues: {}
  };
  
  // 常见的列名映射
  const nodeIdKeywords = ['id', 'nodeid', 'node_id', '节点id', '节点编号', '编号'];
  const nodeLabelKeywords = ['name', 'label', 'title', '名称', '节点名称', '标题'];
  const fromKeywords = ['from', 'source', '起点', '来源', '起始节点', 'fromnode', 'from_node'];
  const toKeywords = ['to', 'target', '终点', '目标', '结束节点', 'tonode', 'to_node'];
  const edgeLabelKeywords = ['relation', 'relationship', 'edgelabel', 'edge_label', '关系', '关系类型', '边标签'];
  const colorKeywords = ['color', 'colour', '颜色', '节点颜色'];
  const radiusKeywords = ['radius', 'size', '半径', '大小', '节点大小'];
  
  const sampleRow = rows[0] || {};
  
  headers.forEach(header => {
    const headerLower = String(header).toLowerCase().trim();
    
    // 收集样本值
    const values = rows.slice(0, 5).map(row => row[header]).filter(v => v !== undefined);
    analysis.sampleValues[header] = values;
    
    // 检查节点ID列
    if (nodeIdKeywords.some(kw => headerLower.includes(kw))) {
      analysis.possibleNodeIdColumns.push(header);
    }
    
    // 检查节点标签列
    if (nodeLabelKeywords.some(kw => headerLower.includes(kw))) {
      analysis.possibleNodeLabelColumns.push(header);
    }
    
    // 检查 from 列
    if (fromKeywords.some(kw => headerLower.includes(kw))) {
      analysis.possibleFromColumns.push(header);
    }
    
    // 检查 to 列
    if (toKeywords.some(kw => headerLower.includes(kw))) {
      analysis.possibleToColumns.push(header);
    }
    
    // 检查边标签列
    if (edgeLabelKeywords.some(kw => headerLower.includes(kw))) {
      analysis.possibleEdgeLabelColumns.push(header);
    }
    
    // 检查颜色列
    if (colorKeywords.some(kw => headerLower.includes(kw))) {
      analysis.possibleColorColumns.push(header);
    }
    
    // 检查大小列
    if (radiusKeywords.some(kw => headerLower.includes(kw))) {
      analysis.possibleRadiusColumns.push(header);
    }
  });
  
  // 如果没有明确识别到，使用第一列作为可能的ID，第二列作为可能的标签
  if (analysis.possibleNodeIdColumns.length === 0 && headers.length > 0) {
    analysis.possibleNodeIdColumns.push(headers[0]);
  }
  if (analysis.possibleNodeLabelColumns.length === 0 && headers.length > 1) {
    analysis.possibleNodeLabelColumns.push(headers[1]);
  }
  
  return analysis;
}

// 根据列映射转换表格数据为节点和边
app.post('/api/data/convert', (req, res) => {
  try {
    const { rows, mapping, dataType } = req.body;
    
    console.log('========================================');
    console.log('  数据转换请求');
    console.log('========================================');
    console.log(`  数据类型: ${dataType}`);
    console.log(`  数据行数: ${rows ? rows.length : 0}`);
    console.log(`  映射配置: ${JSON.stringify(mapping, null, 2)}`);
    console.log('========================================');
    
    if (!rows || !Array.isArray(rows)) {
      console.error('  错误: 缺少数据行');
      return res.status(400).json({
        success: false,
        message: '缺少数据行'
      });
    }
    
    if (!mapping) {
      console.error('  错误: 缺少列映射配置');
      return res.status(400).json({
        success: false,
        message: '缺少列映射配置'
      });
    }
    
    let nodes = [];
    let edges = [];
    const nodeIdMap = new Map(); // 用于跟踪已创建的节点（key: 原始ID/标签 -> value: 节点对象）
    
    // 用于生成唯一ID的辅助函数
    function generateNodeId() {
      return `node_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
    
    function generateEdgeId() {
      return `edge_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
    
    // 获取或创建节点
    function getOrCreateNode(idValue, labelValue, row, context = '') {
      if (!idValue && !labelValue) {
        console.log(`  [${context}] 跳过: 缺少ID和标签值`);
        return null;
      }
      
      const idKey = String(idValue || labelValue).trim();
      
      console.log(`  [${context}] 查找节点: idValue=${idValue}, labelValue=${labelValue}, idKey=${idKey}`);
      
      if (nodeIdMap.has(idKey)) {
        const existingNode = nodeIdMap.get(idKey);
        console.log(`  [${context}] 找到已存在节点: 系统ID=${existingNode.id}, 标签=${existingNode.label}`);
        
        // 更新标签（如果有新的标签值）
        if (labelValue && existingNode.label !== String(labelValue)) {
          console.log(`  [${context}] 更新节点标签: 从 "${existingNode.label}" 改为 "${labelValue}"`);
          existingNode.label = String(labelValue);
        }
        
        return existingNode;
      }
      
      const node = {
        id: generateNodeId(),
        originalId: idValue,
        label: String(labelValue || idValue || '未命名节点'),
        x: 0,
        y: 0,
        color: '#3498db',
        radius: 30
      };
      
      // 尝试从行数据中获取颜色
      if (mapping.nodeColor && row[mapping.nodeColor]) {
        const color = String(row[mapping.nodeColor]).trim();
        if (color.startsWith('#') || color.match(/^rgb/i)) {
          node.color = color;
        }
      }
      
      // 尝试从行数据中获取大小
      if (mapping.nodeRadius && row[mapping.nodeRadius]) {
        const radius = parseInt(row[mapping.nodeRadius]);
        if (!isNaN(radius) && radius >= 10 && radius <= 100) {
          node.radius = radius;
        }
      }
      
      nodes.push(node);
      nodeIdMap.set(idKey, node);
      
      console.log(`  [${context}] 创建新节点: 系统ID=${node.id}, 原始ID=${node.originalId}, 标签=${node.label}`);
      
      return node;
    }
    
    // 打印节点ID映射关系
    function printNodeIdMapping() {
      console.log('');
      console.log('========================================');
      console.log('  节点ID映射关系');
      console.log('========================================');
      console.log(`  总节点数: ${nodeIdMap.size}`);
      console.log('');
      console.log('  原始ID/标签 -> 系统ID (标签)');
      console.log('  ----------------------------------------');
      
      nodeIdMap.forEach((node, key) => {
        console.log(`  "${key}" -> ${node.id} ("${node.label}")`);
      });
      
      console.log('========================================');
    }
    
    // 打印边的连接关系
    function printEdgeConnections() {
      console.log('');
      console.log('========================================');
      console.log('  边连接关系');
      console.log('========================================');
      console.log(`  总边数: ${edges.length}`);
      console.log('');
      console.log('  边ID: from节点 -> to节点 (标签)');
      console.log('  ----------------------------------------');
      
      edges.forEach((edge, index) => {
        const fromNode = nodes.find(n => n.id === edge.from);
        const toNode = nodes.find(n => n.id === edge.to);
        const fromLabel = fromNode ? fromNode.label : '未知';
        const toLabel = toNode ? toNode.label : '未知';
        
        console.log(`  ${index + 1}. ${edge.id}: ${edge.from} ("${fromLabel}") -> ${edge.to} ("${toLabel}")`);
      });
      
      console.log('========================================');
    }
    
    if (dataType === 'nodes') {
      console.log('');
      console.log('  处理纯节点数据...');
      console.log('');
      
      // 纯节点数据
      rows.forEach((row, index) => {
        const idValue = mapping.nodeId ? row[mapping.nodeId] : null;
        const labelValue = mapping.nodeLabel ? row[mapping.nodeLabel] : null;
        
        const node = getOrCreateNode(idValue, labelValue, row, `节点行${index + 1}`);
      });
      
      // 为所有节点分配位置（统一在最后处理，确保位置一致）
      const nodeList = Array.from(nodeIdMap.values());
      const gridSize = Math.ceil(Math.sqrt(nodeList.length));
      nodeList.forEach((node, index) => {
        const rowIdx = Math.floor(index / gridSize);
        const colIdx = index % gridSize;
        node.x = colIdx * 150 + 200;
        node.y = rowIdx * 150 + 200;
      });
      
    } else if (dataType === 'edges') {
      console.log('');
      console.log('  处理纯边数据...');
      console.log('');
      
      // 纯边数据
      rows.forEach((row, index) => {
        const fromValue = mapping.edgeFrom ? row[mapping.edgeFrom] : null;
        const toValue = mapping.edgeTo ? row[mapping.edgeTo] : null;
        
        if (!fromValue || !toValue) {
          console.log(`  [边行${index + 1}] 跳过: 缺少from或to值`);
          return;
        }
        
        console.log(`  [边行${index + 1}] 处理边: from=${fromValue}, to=${toValue}`);
        
        // 创建或获取起点和终点节点
        const fromNode = getOrCreateNode(fromValue, fromValue, row, `边行${index + 1}-起点`);
        const toNode = getOrCreateNode(toValue, toValue, row, `边行${index + 1}-终点`);
        
        if (fromNode && toNode && fromNode.id !== toNode.id) {
          const edge = {
            id: generateEdgeId(),
            from: fromNode.id,
            to: toNode.id,
            label: mapping.edgeLabel ? String(row[mapping.edgeLabel] || '') : '',
            color: '#95a5a6',
            width: 2
          };
          
          edges.push(edge);
          console.log(`  [边行${index + 1}] 创建边: ${edge.id} (${fromNode.id} -> ${toNode.id})`);
        } else if (fromNode && toNode && fromNode.id === toNode.id) {
          console.log(`  [边行${index + 1}] 跳过自环边: from和to是同一个节点`);
        }
      });
      
      // 为所有节点分配位置
      const nodeList = Array.from(nodeIdMap.values());
      const gridSize = Math.ceil(Math.sqrt(nodeList.length));
      nodeList.forEach((node, index) => {
        const rowIdx = Math.floor(index / gridSize);
        const colIdx = index % gridSize;
        node.x = colIdx * 150 + 200;
        node.y = rowIdx * 150 + 200;
      });
      
    } else if (dataType === 'mixed') {
      console.log('');
      console.log('  处理混合数据...');
      console.log('');
      
      // 混合数据（每行可能包含节点和边信息）
      // 第一遍：先处理所有节点，确保节点都被创建
      console.log('  第一遍: 处理所有节点...');
      console.log('');
      
      rows.forEach((row, index) => {
        const idValue = mapping.nodeId ? row[mapping.nodeId] : null;
        const labelValue = mapping.nodeLabel ? row[mapping.nodeLabel] : null;
        
        if (idValue || labelValue) {
          getOrCreateNode(idValue, labelValue, row, `混合行${index + 1}-节点`);
        }
      });
      
      // 第二遍：处理所有边，此时所有节点应该已经存在
      console.log('');
      console.log('  第二遍: 处理所有边...');
      console.log('');
      
      rows.forEach((row, index) => {
        const fromValue = mapping.edgeFrom ? row[mapping.edgeFrom] : null;
        const toValue = mapping.edgeTo ? row[mapping.edgeTo] : null;
        
        if (fromValue && toValue) {
          console.log(`  [混合行${index + 1}] 处理边: from=${fromValue}, to=${toValue}`);
          
          // 获取或创建起点和终点节点
          const fromNode = getOrCreateNode(fromValue, fromValue, row, `混合行${index + 1}-起点`);
          const toNode = getOrCreateNode(toValue, toValue, row, `混合行${index + 1}-终点`);
          
          if (fromNode && toNode && fromNode.id !== toNode.id) {
            const edge = {
              id: generateEdgeId(),
              from: fromNode.id,
              to: toNode.id,
              label: mapping.edgeLabel ? String(row[mapping.edgeLabel] || '') : '',
              color: '#95a5a6',
              width: 2
            };
            
            edges.push(edge);
            console.log(`  [混合行${index + 1}] 创建边: ${edge.id} (${fromNode.id} -> ${toNode.id})`);
          } else if (fromNode && toNode && fromNode.id === toNode.id) {
            console.log(`  [混合行${index + 1}] 跳过自环边: from和to是同一个节点`);
          }
        }
      });
      
      // 为所有节点分配位置
      console.log('');
      console.log('  为节点分配位置...');
      
      const nodeList = Array.from(nodeIdMap.values());
      const gridSize = Math.ceil(Math.sqrt(nodeList.length));
      nodeList.forEach((node, index) => {
        const rowIdx = Math.floor(index / gridSize);
        const colIdx = index % gridSize;
        node.x = colIdx * 150 + 200;
        node.y = rowIdx * 150 + 200;
      });
    }
    
    // 打印最终的映射关系
    printNodeIdMapping();
    printEdgeConnections();
    
    console.log('');
    console.log('========================================');
    console.log('  数据转换完成');
    console.log('========================================');
    console.log(`  最终节点数: ${nodes.length}`);
    console.log(`  最终边数: ${edges.length}`);
    console.log('========================================');
    
    res.json({
      success: true,
      data: {
        nodes: nodes,
        edges: edges,
        totalNodes: nodes.length,
        totalEdges: edges.length
      }
    });
    
  } catch (error) {
    console.error('转换数据失败:', error);
    res.status(500).json({
      success: false,
      message: '转换数据失败',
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
  console.log('  - POST /api/data/parse       - 解析数据文件（导入预览）');
  console.log('  - POST /api/data/convert     - 转换表格数据为节点边');
  console.log('========================================');
});
