# 直接使用本地构建产物，无需在容器内安装依赖和构建
FROM nginx:alpine

# 复制本地构建产物
COPY dist/ /usr/share/nginx/html/

# 复制 nginx 配置
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
