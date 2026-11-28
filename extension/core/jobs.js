export function shouldFinishJob(job, states) {
  if (!job?.enqueueComplete || job.status === 'failed' || job.status === 'interrupted' || !Array.isArray(job.downloadIds) || job.downloadIds.length === 0) return false;
  return states.length === job.downloadIds.length && states.every(s => s.state === 'complete');
}

export function shouldResumeJob(job, now = Date.now(), staleAfterMs = 120_000) {
  if (!job || job.status === 'failed' || job.status === 'complete') return false;
  if (job.status === 'queued' || job.status === 'interrupted') return true;
  const heartbeat = Date.parse(job.heartbeatAt || job.updatedAt || job.createdAt || '');
  if (job.status === 'downloading') {
    // Files still being queued by a worker that stopped answering: start the job over.
    return !job.enqueueComplete && Number.isFinite(heartbeat) && now - heartbeat >= staleAfterMs;
  }
  if (['capturing','saving'].includes(job.status)) {
    return !Number.isFinite(heartbeat) || now - heartbeat >= staleAfterMs;
  }
  return false;
}

const downloadErrors = {
  USER_CANCELED: 'Download cancelado.',
  USER_SHUTDOWN: 'O Chrome foi fechado durante o download.',
  CRASH: 'O Chrome foi fechado durante o download.',
  FILE_NO_SPACE: 'Não há espaço livre no disco.',
  FILE_ACCESS_DENIED: 'O Chrome não tem permissão para gravar na pasta de downloads.',
  FILE_NAME_TOO_LONG: 'O caminho do arquivo ficou longo demais.',
  FILE_TOO_LARGE: 'O arquivo é grande demais para a pasta de destino.',
  FILE_BLOCKED: 'O Chrome ou o antivírus bloqueou o arquivo.',
  FILE_SECURITY_CHECK_FAILED: 'O Chrome ou o antivírus bloqueou o arquivo.',
  FILE_VIRUS_INFECTED: 'O Chrome ou o antivírus bloqueou o arquivo.'
};

export function downloadErrorMessage(code) {
  const reason = typeof code === 'string' ? code : '';
  if (downloadErrors[reason]) return downloadErrors[reason];
  if (/^NETWORK_/.test(reason)) return 'Falha de rede durante o download.';
  return reason ? `Download interrompido pelo Chrome (${reason}).` : 'Download interrompido pelo Chrome.';
}
