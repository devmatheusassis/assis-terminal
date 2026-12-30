FROM python:3.13-alpine
RUN apk add --no-cache bash zsh zsh-autosuggestions zsh-syntax-highlighting coreutils grep sed gawk findutils \
    curl wget jq git nano vim less file tree htop procps-ng ncurses ncurses-terminfo tzdata openssl openssh-client \
    rsync util-linux-misc tar gzip zip unzip sqlite tmux iputils iproute2 bind-tools nmap mosquitto-clients
RUN pip install --no-cache-dir aiohttp==3.* asyncssh==2.* pyfiglet==1.0.4
RUN case "$(uname -m)" in x86_64) a=amd64;; aarch64) a=aarch64;; *) exit 1;; esac \
    && curl -fsSL --retry 3 -o /usr/bin/ha "https://github.com/home-assistant/cli/releases/download/6.2.0/ha_$a" \
    && chmod 755 /usr/bin/ha \
    && ln -s /homeassistant /config
ENV PYTHONUNBUFFERED=1 LANG=C.UTF-8
COPY app.py boasvindas.py idioma.py pedidos.py config.yaml /app/
COPY shell /app/shell
COPY web /app/web
CMD ["python", "/app/app.py"]
