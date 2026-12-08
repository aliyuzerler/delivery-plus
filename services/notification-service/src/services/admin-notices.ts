/**
 * #215: the in-app notices of staff decisions, by message key (#151). The apps translate the key;
 * the Turkish title and message are stored for older clients (Faz 1: the fallback locale is
 * Turkish). `note` is the reviewer's own words to the person, shown as written; nothing else in
 * params is free text.
 */
export const ADMIN_NOTICES: Record<string, { title: string; message: (params: Record<string, string>) => string }> = {
  'driver.application_approved': {
    title: 'Başvuru onaylandı',
    message: () => 'Kurye başvurunuz onaylandı. Artık çevrimiçi olabilirsiniz.',
  },
  'driver.application_rejected': {
    title: 'Başvuruda düzeltme gerekli',
    message: (p) => `Kurye başvurunuz onaylanmadı.${p.note ? ` İnceleyenin notu: ${p.note}` : ''} Bilgileri düzeltip yeniden gönderebilirsiniz.`,
  },
  'restaurant.application_approved': {
    title: 'Restoran onaylandı',
    message: (p) => `${p.restaurantName ?? 'Restoranınız'} onaylandı ve artık sipariş alabilir.`,
  },
  'restaurant.application_rejected': {
    title: 'Restoranda düzeltme gerekli',
    message: (p) => `${p.restaurantName ?? 'Restoranınız'} onaylanmadı.${p.note ? ` İnceleyenin notu: ${p.note}` : ''} Bilgileri düzeltip yeniden gönderebilirsiniz.`,
  },
  'driver.review_withdrawn': {
    title: 'Başvuru yeniden inceleniyor',
    message: () => 'Kurye başvurunuzdaki son karar geri alındı. Başvurunuz yeniden inceleniyor.',
  },
  'restaurant.review_withdrawn': {
    title: 'Restoran yeniden inceleniyor',
    message: (p) => `${p.restaurantName ?? 'Restoranınız'} hakkındaki son karar geri alındı. Restoran yeniden inceleniyor.`,
  },
  'driver.suspended': {
    title: 'Sürüş duraklatıldı',
    message: () => 'Kurye hesabınız Delivery Plus tarafından askıya alındı. Bir hata olduğunu düşünüyorsanız destek ekibiyle iletişime geçin.',
  },
  'driver.reactivated': {
    title: 'Sürüş devam ediyor',
    message: () => 'Kurye hesabınız yeniden etkinleştirildi. Yine çevrimiçi olabilirsiniz.',
  },
  'restaurant.suspended': {
    title: 'Restoran askıya alındı',
    message: (p) => `${p.restaurantName ?? 'Restoranınız'} Delivery Plus tarafından askıya alındı ve müşterilere görünmez. Ayrıntılar için destek ekibiyle iletişime geçin.`,
  },
  'restaurant.reactivated': {
    title: 'Restoran yeniden etkinleştirildi',
    message: (p) => `${p.restaurantName ?? 'Restoranınız'} yeniden etkinleştirildi. Hazır olduğunuzda açabilirsiniz.`,
  },
  'account.reactivated': {
    title: 'Hesap yeniden etkinleştirildi',
    message: () => 'Delivery Plus hesabınız yeniden etkinleştirildi. Yeniden oturum açabilirsiniz.',
  },
};
