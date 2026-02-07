# 离线文件数据处理桌面应用 - 项目设计文档

## 1. 系统架构

```mermaid
flowchart TD
    subgraph Electron["Electron 主进程"]
        Main[Main Process]
        IPC[IPC Handler]
        FileSystem[文件系统操作]
        Backup[备份管理]
        Logger[日志系统]
    end

    subgraph Renderer["Electron 渲染进程"]
        React[React App]
        AntD[Ant Design Pro]
        Store[状态管理]
    end

    subgraph DataEngine["数据处理引擎"]
        XLSX[xlsx 解析器]
        CSV[csv-parser]
        Matcher[数据匹配器]
        Validator[数据验证器]
    end

    React --> |用户操作| IPC
    IPC --> |文件读取| FileSystem
    IPC --> |数据处理| DataEngine
    DataEngine --> |处理结果| IPC
    IPC --> |备份| Backup
    IPC --> |日志| Logger
    FileSystem --> |文件数据| DataEngine
```

## 2. 功能模块架构

```mermaid
flowchart LR
    subgraph Upload["文件上传模块"]
        U1[拖拽上传]
        U2[格式验证]
        U3[进度显示]
    end

    subgraph Match["数据匹配模块"]
        M1[列选择器]
        M2[主键配置]
        M3[匹配算法]
        M4[精确/模糊匹配]
    end

    subgraph Preview["预览模块"]
        P1[表格预览]
        P2[分页导航]
        P3[高亮显示]
        P4[排序筛选]
    end

    subgraph Export["导出模块"]
        E1[格式选择]
        E2[路径选择]
        E3[文件生成]
    end

    Upload --> Match --> Preview --> Export
```

## 3. 数据流程图

```mermaid
flowchart TD
    Start([开始]) --> Upload[上传文件A和文件B]
    Upload --> Validate{格式验证}
    Validate -->|失败| Error1[显示错误提示]
    Error1 --> Upload
    Validate -->|成功| Parse[解析文件数据]
    Parse --> Backup1[创建备份]
    Backup1 --> SelectCols[选择数据特征列]
    SelectCols --> SelectKey[选择主键列]
    SelectKey --> MatchMode{选择匹配模式}
    MatchMode -->|精确匹配| ExactMatch[精确匹配处理]
    MatchMode -->|模糊匹配| FuzzyMatch[模糊匹配处理]
    ExactMatch --> Merge[数据合并]
    FuzzyMatch --> Merge
    Merge --> Validate2{匹配率检查}
    Validate2 -->|<80%| Warning[警告提示]
    Warning --> Preview[预览结果]
    Validate2 -->|>=80%| Preview
    Preview --> Export{导出文件}
    Export -->|CSV| ExportCSV[生成CSV]
    Export -->|Excel| ExportExcel[生成Excel]
    ExportCSV --> Save[保存文件]
    ExportExcel --> Save
    Save --> End([完成])
```

## 4. 接口清单

### IPC 通信接口

| 接口名称          | 方向            | 描述         |
| ----------------- | --------------- | ------------ |
| `file:upload`     | Renderer → Main | 上传文件     |
| `file:parse`      | Renderer → Main | 解析文件内容 |
| `file:validate`   | Renderer → Main | 验证文件格式 |
| `data:match`      | Renderer → Main | 执行数据匹配 |
| `data:preview`    | Renderer → Main | 获取预览数据 |
| `file:export`     | Renderer → Main | 导出结果文件 |
| `file:selectPath` | Renderer → Main | 选择保存路径 |
| `file:openFolder` | Renderer → Main | 打开文件夹   |
| `backup:create`   | Renderer → Main | 创建备份     |
| `backup:restore`  | Renderer → Main | 恢复备份     |
| `log:write`       | Renderer → Main | 写入日志     |
| `app:checkUpdate` | Renderer → Main | 检查更新     |
| `app:getLocale`   | Renderer → Main | 获取语言设置 |
| `app:setLocale`   | Renderer → Main | 设置语言     |

## 5. UI/UX 规范

### 色彩系统

- **主色调**: `#1890ff` (Ant Design 蓝)
- **成功色**: `#52c41a` (绿色 - 已补充数据高亮)
- **警告色**: `#faad14` (橙色 - 未匹配数据高亮)
- **错误色**: `#ff4d4f` (红色)
- **背景色**: `#f0f2f5` (浅灰)
- **卡片背景**: `#ffffff`
- **边框色**: `#d9d9d9`

### 字体规范

- **主字体**: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial`
- **标题字号**: 24px / 20px / 16px
- **正文字号**: 14px
- **辅助文字**: 12px

### 间距规范

- **基础单位**: 8px
- **卡片内边距**: 24px
- **组件间距**: 16px
- **紧凑间距**: 8px

### 圆角规范

- **卡片圆角**: 8px
- **按钮圆角**: 4px
- **输入框圆角**: 4px

### 阴影规范

- **卡片阴影**: `0 2px 8px rgba(0, 0, 0, 0.09)`
- **悬浮阴影**: `0 4px 12px rgba(0, 0, 0, 0.15)`

## 6. 文件结构

```
data-processor/
├── electron/                    # Electron 主进程
│   ├── main.js                 # 主进程入口
│   ├── preload.js              # 预加载脚本
│   ├── ipc/                    # IPC 处理器
│   │   ├── fileHandler.js      # 文件操作
│   │   ├── dataHandler.js      # 数据处理
│   │   └── systemHandler.js    # 系统操作
│   ├── services/               # 服务层
│   │   ├── fileService.js      # 文件服务
│   │   ├── matchService.js     # 匹配服务
│   │   ├── backupService.js    # 备份服务
│   │   └── logService.js       # 日志服务
│   └── utils/                  # 工具函数
│       ├── fileValidator.js    # 文件验证
│       └── logger.js           # 日志工具
├── src/                        # React 前端
│   ├── main.jsx               # 入口文件
│   ├── App.jsx                # 根组件
│   ├── locales/               # 国际化
│   │   ├── zh-CN.json
│   │   └── en-US.json
│   ├── components/            # 组件
│   │   ├── FileUploader/
│   │   ├── ColumnSelector/
│   │   ├── DataPreview/
│   │   └── ExportPanel/
│   ├── pages/                 # 页面
│   │   └── Home/
│   ├── stores/                # 状态管理
│   │   └── useAppStore.js
│   └── styles/                # 样式
│       └── global.scss
├── package.json
├── vite.config.js
├── electron-builder.yml
├── Dockerfile
└── README.md
```
