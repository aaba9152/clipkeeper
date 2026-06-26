export function toDouyinNoWatermarkUrl(mediaUrl: string) {
  try {
    const url = new URL(mediaUrl);
    url.pathname = url.pathname.replace(/\/playwm(\/|$)/i, "/play$1");
    return url.toString();
  } catch {
    return mediaUrl.replace(/\/playwm(\/|$)/i, "/play$1");
  }
}

export function isLikelyDouyinWatermarkUrl(mediaUrl: string) {
  return /\/playwm(?:\/|\?|$)/i.test(mediaUrl);
}

export function preferDouyinNoWatermarkUrl(mediaUrls: string[]) {
  const normalizedUrls = [...new Set(mediaUrls.map(toDouyinNoWatermarkUrl))];

  return normalizedUrls.sort((left, right) => {
    const leftWatermark = isLikelyDouyinWatermarkUrl(left) ? 1 : 0;
    const rightWatermark = isLikelyDouyinWatermarkUrl(right) ? 1 : 0;

    if (leftWatermark !== rightWatermark) {
      return leftWatermark - rightWatermark;
    }

    const leftVod = /(douyinvod|bytevod|tos-cn-v-2774|\/play(?:\/|\?))/i.test(left) ? 1 : 0;
    const rightVod = /(douyinvod|bytevod|tos-cn-v-2774|\/play(?:\/|\?))/i.test(right) ? 1 : 0;

    if (leftVod !== rightVod) {
      return rightVod - leftVod;
    }

    return right.length - left.length;
  })[0] ?? null;
}
