FROM eclipse-temurin:21-jre-jammy

RUN apt-get update \
  && apt-get install --yes --no-install-recommends ca-certificates curl zstd \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --gid 10001 photon \
  && useradd --uid 10001 --gid photon --home-dir /data --no-create-home --shell /usr/sbin/nologin photon \
  && install --directory --owner photon --group photon /data /opt/photon

ADD --checksum=sha256:6ea66d598a3f6fc1b59b0f81ad4f8abee72ccdb9d3db03bc12008974cdebd58d \
  https://github.com/komoot/photon/releases/download/1.2.1/photon-1.2.1.jar \
  /opt/photon/photon.jar

COPY --chown=photon:photon infra/photon/bootstrap.sh /opt/photon/bootstrap.sh

RUN chmod 0555 /opt/photon/bootstrap.sh /opt/photon/photon.jar

USER photon
WORKDIR /data
VOLUME ["/data"]
EXPOSE 2322

ENTRYPOINT ["java", "-jar", "/opt/photon/photon.jar"]
CMD ["serve", "-data-dir", "/data", "-listen-ip", "0.0.0.0", "-listen-port", "2322", "-default-language", "uk", "-max-results", "8", "-max-reverse-results", "8", "-query-timeout", "2", "-metrics-enable", "prometheus"]
