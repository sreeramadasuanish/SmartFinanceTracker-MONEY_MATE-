FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html styles.css app.js sample-bank.csv logo.svg logo-mark.svg favicon.svg /usr/share/nginx/html/
EXPOSE 80
