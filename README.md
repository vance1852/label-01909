# 离线文件数据处理桌面应用 / Offline Data File Processing Desktop Application

## 系统要求

- **Node.js**: >= 20.0.0 (必需)
- **npm**: >= 10.0.0 (推荐)

> ⚠️ 安装依赖前请确保 Node.js 版本不低于 20.x，否则安装将失败。

本应用提供两种运行模式：Electron 桌面应用（主形态）和 Docker Web 版（演示/开发用途）。

> ⚠️ **重要说明**：桌面版为本应用的主要形态，提供完整的离线数据处理能力。Web 版仅用于演示或开发调试，部分依赖本地文件系统的功能（备份、事务管理、断点续处理等）不可用。

核心的文件上传、数据匹配、结果预览、文件导出功能在两种模式下均完整可用，差异如下：

| 功能 | Electron 桌面版 | Docker Web 版 |
| --- | --- | --- |
| 文件上传（点击/拖拽） | ✅ | ✅ |
| CSV / Excel / TSV 解析 | ✅ Node.js 端处理 | ✅ 浏览器端处理 |
| 精确匹配 / 模糊匹配 | ✅ Worker 线程 | ✅ 浏览器主线程 |
| 结果预览（分页/排序/筛选/高亮） | ✅ | ✅ |
| 文件导出 | ✅ 选择保存路径 | ✅ 浏览器下载 |
| 中英文切换 | ✅ | ✅ |
| 相似列名智能提示 | ✅ | ✅ |
| 低匹配率警告（<80%） | ✅ | ✅ |
| 原始文件自动备份 | ✅ 本地备份目录 | ❌ |
| 事务管理 / 回滚 | ✅ | ❌ |
| 断点续处理 | ✅ 文件级持久化 | ⚠️ localStorage（刷新后需重新上传文件） |
| 错误日志（按日分割，保留30天） | ✅ 本地日志文件 | ❌ 仅 console |
| 导出时保持 Excel 原始格式/宏 | ✅ 读取原始 workbook | ❌ 新建 workbook |
| 一键打开导出文件夹 | ✅ | ❌ |
| 大文件处理（Worker 线程 + 30分钟超时） | ✅ | ⚠️ 受浏览器内存限制 |

## How to Run

### 方式一：Electron 桌面应用（完整功能）

```bash
# 进入项目目录
cd data-processor

# 安装依赖（如遇网络问题，先设置 Electron 镜像）
# macOS/Linux:
export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install

# Windows PowerShell:
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install

# 开发模式运行
npm run electron:dev

# 构建桌面应用
npm run electron:build        # 当前平台
npm run electron:build:win    # Windows
npm run electron:build:mac    # macOS
npm run electron:build:linux  # Linux
```

### 方式二：Docker 运行（Web 版）

```bash
docker-compose up --build -d
# 访问 http://localhost:8081
```

Docker 部署为纯浏览器版本，文件解析和数据匹配全部在浏览器端完成，无需后端服务。支持完整的上传、匹配、预览、导出流程。导出通过浏览器下载实现。

> 注：Web 版不支持备份/事务/断点续处理等依赖本地文件系统的功能，这些功能仅在 Electron 桌面版中可用。

### 方式三：仅前端开发

```bash
cd data-processor
npm install --ignore-scripts
npm run dev
# 访问 http://localhost:5173
```

## Services

| 服务           | 端口 | 说明                |
| -------------- | ---- | ------------------- |
| data-processor | 8081 | 数据处理应用 Web 版 |

## 测试

### 自动化测试

项目包含 6 个测试套件，共 300 个测试用例，覆盖所有核心功能。

```bash
cd data-processor
npm install

# 运行全部测试
node test/run-all-tests.js

# 单独运行某个测试套件
node test/test-matchService.js      # 匹配服务测试 (76项)
node test/test-fileService.js       # 文件服务测试 (60项)
node test/test-backupService.js     # 备份服务测试 (28项)
node test/test-logService.js        # 日志服务测试 (24项)
node test/test-webMatchService.js   # Web端匹配一致性测试 (40项)
node test/test-integration.js       # 端到端集成测试 (72项)
```

#### 测试覆盖范围

| 测试套件 | 用例数 | 覆盖内容 |
| --- | --- | --- |
| MatchService 单元测试 | 76 | 编辑距离算法、相似度计算、相似列名检测、精确匹配、模糊匹配、大小写/空格处理、低匹配率警告、空数据/空主键/重复主键边界情况、分页预览 |
| FileService 单元测试 | 60 | 5种格式验证、不支持格式拒绝及友好错误提示、文件不存在检测、CSV/Excel/TSV解析、中文编码检测、进度回调、多数据集解析、CSV/Excel/TSV导出及重新解析验证、特殊字符处理、文件名生成 |
| BackupService 单元测试 | 28 | 初始化、文件复制备份、数据直接备份、多次备份、恢复备份、不存在备份的友好错误提示、备份列表、过期清理、目录结构 |
| LogService 单元测试 | 24 | 初始化、四个日志级别、时间戳格式、附加对象/字符串数据、Error对象堆栈记录、按日分割、30天自动清理 |
| Web MatchService 一致性测试 | 40 | Web端匹配逻辑全覆盖 + 与Electron端逐行数据一致性对比验证（编辑距离、匹配结果、统计数据） |
| 端到端集成测试 | 72 | 4个真实数据场景（员工Excel、员工CSV、学生跨表匹配、产品销售匹配）完整的解析→匹配→导出流程，备份恢复、统计一致性验证、文件名生成 |

### 手动测试

本应用为离线桌面应用，无需登录账号。

#### 测试数据文件

测试数据位于 `test-data/` 目录：

| 文件名                     | 类型  | 记录数 | 用途                     |
| -------------------------- | ----- | ------ | ------------------------ |
| source_employees.xlsx      | Excel | 15     | 员工基础信息（数据源）   |
| target_employees.xlsx      | Excel | 13     | 员工项目信息（目标文件） |
| file_a_source.csv          | CSV   | 25     | 员工数据源（CSV版）      |
| file_b_target.csv          | CSV   | 22     | 员工目标文件（CSV版）    |
| file_a_products.csv        | CSV   | 20     | 产品主数据               |
| file_b_sales.csv           | CSV   | 35     | 销售订单数据             |
| file_a_students_source.csv | CSV   | 20     | 学生成绩数据             |
| file_b_students_target.csv | CSV   | 23     | 学生综合信息             |

#### 测试场景一：Excel 员工数据补充（精确匹配）

**测试目的：** 验证 Excel 文件解析、精确匹配、数据补充功能

**测试步骤：**

1. **启动应用**

   ```bash
   cd data-processor
   npm run electron:dev
   ```

2. **上传文件**
   - 点击左侧上传区域，选择 `test-data/source_employees.xlsx` 作为文件A（数据源）
   - 点击右侧上传区域，选择 `test-data/target_employees.xlsx` 作为文件B（目标文件）
   - 等待文件解析完成，显示绿色勾号

3. **选择特征列**
   - 点击"下一步"进入特征选择页面
   - 文件A主键列：选择 `employee_id`
   - 文件B主键列：选择 `employee_id`
   - 匹配模式：选择"精确匹配"
   - 需要补充的列：勾选 `salary`, `email`, `phone`, `performance_score`, `location`

4. **预览结果**
   - 点击"下一步"进入预览页面
   - 查看匹配统计：
     - 总行数：13
     - 匹配成功：10（绿色高亮）
     - 未匹配：3（橙色高亮，EMP016/017/018）
     - 匹配率：77%（低于80%会显示警告）

5. **导出文件**
   - 选择导出格式：Excel (.xlsx)
   - 点击"导出文件"按钮
   - 选择保存路径
   - 导出成功后可点击"打开文件夹"查看结果

**预期结果：**

- EMP001-EMP012 的 salary, email, phone 等字段被正确补充
- EMP016/017/018 的补充字段显示为空值（橙色高亮）
- 导出文件保留原始列顺序和数据

---

#### 测试场景二：CSV 产品销售数据（含未匹配数据）

**测试目的：** 验证 CSV 文件处理、未匹配数据高亮显示

**测试步骤：**

1. 上传 `test-data/file_a_products.csv` 作为文件A
2. 上传 `test-data/file_b_sales.csv` 作为文件B
3. 主键列：文件A选择 `product_code`，文件B选择 `product_code`
4. 补充列：勾选 `product_name`, `category`, `brand`, `unit_price`, `cost_price`

**预期结果：**

- 前30条订单匹配成功（绿色）
- 最后5条订单（SKU-99999, SKU-88888等）未匹配（橙色）
- 匹配率约 86%

---

#### 测试场景三：学生数据（模糊匹配）

**测试目的：** 验证模糊匹配功能（姓名不完全一致的情况）

**测试步骤：**

1. 上传 `test-data/file_a_students_source.csv` 作为文件A
2. 上传 `test-data/file_b_students_target.csv` 作为文件B
3. 主键列：文件A选择 `student_name`，文件B选择 `name`
4. **匹配模式：选择"模糊匹配"**
5. 模糊匹配阈值：设置为 0.7
6. 补充列：勾选 `math_score`, `english_score`, `total_score`, `rank`

**预期结果：**

- "李娜" 与 "李娜同学" 成功匹配（相似度约 0.67）
- "张伟" 与 "张伟" 精确匹配
- 新生甲/乙、转学生A 未匹配（橙色）
- 相似列名提示会显示可能的匹配建议

---

#### 测试场景四：CSV 分隔符导出

**测试目的：** 验证 CSV 导出时的分隔符选项

**测试步骤：**

1. 完成任意一个测试场景的数据匹配
2. 在导出页面选择格式：CSV (.csv)
3. 分隔符选择：分别测试"逗号"、"分号"、"制表符"
4. 导出文件并用文本编辑器打开验证

---

#### 功能验证清单

| 功能         | 验证点               | 预期结果                   |
| ------------ | -------------------- | -------------------------- |
| 文件上传     | 拖拽/点击上传        | 显示进度条和文件信息       |
| 格式验证     | 上传 .txt 文件       | 显示"不支持的文件格式"错误 |
| 文件大小     | 上传超过100MB文件    | 显示文件过大错误           |
| 精确匹配     | 主键完全一致         | 正确匹配并补充数据         |
| 模糊匹配     | 主键相似但不完全一致 | 根据阈值进行匹配           |
| 数据高亮     | 预览表格             | 绿色=已补充，橙色=未匹配   |
| 分页功能     | 切换每页条数         | 支持10/20/50/100行         |
| 排序功能     | 点击列标题           | 升序/降序排列              |
| 筛选功能     | 点击筛选图标         | 按关键字筛选数据           |
| Excel导出    | 导出.xlsx            | 文件可用Excel打开          |
| CSV导出      | 导出.csv             | 分隔符正确                 |
| 语言切换     | 设置中切换语言       | 界面文字切换为英文/中文    |
| 低匹配率警告 | 匹配率<80%           | 显示黄色警告提示           |

---

## 项目架构

```
data-processor/
├── electron/                    # Electron 主进程
│   ├── main.js                  # 主进程入口
│   ├── preload.js               # 预加载脚本（IPC桥接）
│   ├── ipc/                     # IPC 处理器
│   │   ├── fileHandler.js       # 文件操作处理
│   │   ├── dataHandler.js       # 数据匹配处理
│   │   └── systemHandler.js     # 系统操作处理
│   ├── services/                # 后端服务
│   │   ├── fileService.js       # 文件解析/导出服务
│   │   ├── matchService.js      # 数据匹配算法
│   │   ├── backupService.js     # 备份管理服务
│   │   ├── transactionService.js # 事务管理服务
│   │   ├── logService.js        # 日志服务
│   │   └── updateService.js     # 更新检查服务
│   └── workers/
│       └── matchWorker.js       # 匹配算法Worker线程
├── src/                         # 前端源码
│   ├── App.jsx                  # 主应用组件
│   ├── main.jsx                 # 入口文件
│   ├── i18n.js                  # 国际化配置
│   ├── components/              # UI组件
│   │   ├── FileUploader.jsx     # 文件上传组件
│   │   ├── ColumnSelector.jsx   # 列选择组件
│   │   ├── DataPreview.jsx      # 数据预览组件
│   │   └── HelpModal.jsx        # 帮助弹窗
│   ├── services/                # Web端服务（Docker/浏览器环境）
│   │   ├── webAdapter.js        # electronAPI 浏览器适配层
│   │   ├── webFileService.js    # 浏览器端文件解析/导出
│   │   └── webMatchService.js   # 浏览器端数据匹配
│   ├── stores/
│   │   └── useAppStore.js       # Zustand 状态管理
│   ├── styles/
│   │   └── global.scss          # 全局样式
│   └── locales/                 # 国际化文件
│       ├── zh-CN.json           # 中文
│       └── en-US.json           # 英文
├── test/                        # 测试文件
│   ├── run-all-tests.js         # 全量测试运行器
│   ├── test-matchService.js     # 匹配服务测试
│   ├── test-fileService.js      # 文件服务测试
│   ├── test-backupService.js    # 备份服务测试
│   ├── test-logService.js       # 日志服务测试
│   ├── test-webMatchService.js  # Web端匹配一致性测试
│   ├── test-integration.js      # 端到端集成测试
│   └── test-match.js            # 原始匹配测试脚本
├── Dockerfile                   # Docker构建文件
├── nginx.conf                   # Nginx配置
├── vite.config.js               # Vite构建配置
└── package.json                 # 项目依赖
```

## 核心功能

1. **文件上传** — 支持上传两个数据文件（文件A数据源，文件B目标文件），支持 CSV/Excel/TSV 格式，拖拽上传，实时进度，格式验证
2. **数据匹配与补充** — 基于主键列精确匹配或模糊匹配（Levenshtein距离），将文件A的数据补充到文件B，支持多列同时选择，相似列名智能提示
3. **结果预览** — 表格预览支持分页（10/20/50/100行）、多列排序、条件筛选，绿色高亮已补充数据，橙色高亮未匹配数据
4. **结果导出** — 支持 Excel/CSV/TSV 格式导出，CSV支持选择分隔符，文件名自动带时间戳，一键打开文件夹
5. **数据保障** — 自动备份原始文件，事务管理支持回滚，匹配率低于80%警告，断点续处理，完整错误日志
6. **国际化** — 中文/英文双语界面

## 技术栈

| 类别 | 技术 |
| --- | --- |
| 前端框架 | React + Ant Design |
| 状态管理 | Zustand |
| 数据处理 | xlsx (SheetJS) + csv-parser |
| 数据匹配 | 原生JS + lodash |
| 国际化 | i18next + react-i18next |
| 备份/事务 | fs-extra |
| 桌面打包 | Electron + electron-builder |
| Web部署 | Docker + Nginx |
| 构建工具 | Vite |

## 技术限制说明

### Excel 格式与宏保留的限制

本项目使用 `xlsx` (SheetJS Community Edition) 处理 Excel 文件。代码通过 `bookVBA: true`、重用原始 workbook 对象等方式尽力保留格式，但以下情况可能无法完美保留：

- 复杂公式、图表和图形、条件格式、数据验证规则
- 依赖特定 Excel 内部对象的复杂宏
- 外部工作簿链接引用

建议对包含上述特性的关键文件在导出后手动验证。

### 支持的文件格式

| 格式 | 扩展名 | 说明 |
| --- | --- | --- |
| CSV | .csv | 逗号分隔值文件 |
| Excel | .xlsx | Excel 2007+ 格式 |
| Excel (带宏) | .xlsm | 支持 VBA 宏的 Excel 格式 |
| Excel (旧版) | .xls | Excel 97-2003 格式 |
| TSV | .tsv | 制表符分隔值文件 |


