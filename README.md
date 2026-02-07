# 离线文件数据处理桌面应用 / Offline Data File Processing Desktop Application

## How to Run

### 方式一：Electron 桌面应用（完整功能）

```bash
# 进入项目目录
cd data-processor

# 安装依赖（如遇网络问题，先设置镜像）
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

### 方式二：Docker 运行（Web 预览版）

```bash
docker-compose up --build -d
# 访问 http://localhost:8081
```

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

## 测试账号

本应用为离线桌面应用，无需登录账号。

## 测试数据与详细测试流程

### 测试数据文件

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

### 测试场景一：Excel 员工数据补充（精确匹配）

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

### 测试场景二：CSV 产品销售数据（含未匹配数据）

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

### 测试场景三：学生数据（模糊匹配）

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

### 测试场景四：CSV 分隔符导出

**测试目的：** 验证 CSV 导出时的分隔符选项

**测试步骤：**

1. 完成任意一个测试场景的数据匹配
2. 在导出页面选择格式：CSV (.csv)
3. 分隔符选择：分别测试"逗号"、"分号"、"制表符"
4. 导出文件并用文本编辑器打开验证

---

### 功能验证清单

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

## 题目内容

开发一个功能完整的离线文件数据处理桌面应用，该应用需包含用户友好的前端界面和高效可靠的本地后端处理功能。

### 核心功能

1. **文件上传功能**
   - 支持上传两个数据文件（文件A作为数据源，文件B作为目标补充文件）
   - 支持格式：CSV (.csv)、Excel (.xlsx, .xls)、TSV (.tsv)
   - 文件类型验证、上传进度显示、错误提示

2. **数据匹配与补充功能**
   - 基于主键列进行数据匹配
   - 支持精确匹配和模糊匹配两种模式
   - 列选择界面支持搜索、批量选择
   - 相似列名智能提示

3. **结果生成功能**
   - 自动生成带时间戳的结果文件
   - 支持导出为 CSV、Excel 格式
   - CSV 支持选择分隔符
   - 一键打开文件所在文件夹

4. **数据预览功能**
   - 表格预览支持分页、排序、筛选
   - 已补充数据绿色高亮
   - 未匹配数据橙色高亮
   - 匹配统计信息展示

5. **数据处理保障**
   - 自动备份原始文件
   - 匹配率低于80%时警告提示
   - 完整的错误日志记录

6. **国际化支持**
   - 中文/英文双语界面
   - 可通过设置切换语言

### 技术栈

- 前端框架: React + Ant Design
- 数据处理: xlsx + csv-parser
- 状态管理: Zustand
- 国际化: i18next
- 桌面打包: Electron + electron-builder
