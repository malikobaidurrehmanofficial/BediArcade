FROM nginx:1.27-alpine

# Remove default site
RUN rm -f /etc/nginx/conf.d/default.conf

# Copy reverse-proxy config
COPY nginx.conf /etc/nginx/conf.d/bediarcade.conf

# Copy portal static files & all image assets (PNG, WebP, SVG)
COPY index.html /usr/share/nginx/html/index.html
COPY css/ /usr/share/nginx/html/css/
COPY js/ /usr/share/nginx/html/js/
COPY assets/ /usr/share/nginx/html/assets/

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/api/health/gateway | grep -q '"status":"ok"' || exit 1
