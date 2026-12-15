# LUNAREA 웹 호스팅(Render 무료 docker 등). 인쇄 묶음 PDF를 위해 Chromium을 함께 설치한다.
# 글꼴: PDF·화면 글자는 번들 Pretendard(app/vendor/fonts)를 file URL로 읽으므로 fonts-noto-cjk는 넣지 않는다(이미지 크기 절약).
FROM node:22-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV CHROME_PATH=/usr/bin/chromium HOST=0.0.0.0 NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
RUN mkdir -p state
# Render가 PORT를 정해 준다(없으면 4317)
EXPOSE 4317
CMD ["npm", "start"]
