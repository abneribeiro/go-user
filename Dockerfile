# syntax=docker/dockerfile:1

# The frontend build is plain files, so it runs once on the host platform.
FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /src/web

COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

COPY web/ ./
# Writes to /src/internal/web/dist, the path go:embed reads in the next stage.
RUN npm run build

FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS build
WORKDIR /src

RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=bind,source=go.mod,target=go.mod \
    --mount=type=bind,source=go.sum,target=go.sum \
    go mod download

# A read-only bind mount of the context cannot take the build output, so the
# source is copied and the dist from the web stage is laid over it.
COPY go.mod go.sum ./
COPY cmd/ cmd/
COPY internal/ internal/
COPY --from=web /src/internal/web/dist internal/web/dist

ARG TARGETOS TARGETARCH
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags="-s -w" -o /out/ ./cmd/api ./cmd/seed

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/api /out/seed /
USER nonroot:nonroot
EXPOSE 8080
ENTRYPOINT ["/api"]
