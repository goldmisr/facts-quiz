/* بانر الإعلان — في التطبيق بس، وفي شاشة النتيجة وصفحة المصادر بس.
   على الويب مفيش بانر (مفيش وحدة إعلان للبانر)، فالدوال دي بتعمل ولا حاجة. */
(function () {
  'use strict';
  window.FQBanner = {
    show: function (slot) {
      try {
        if (window.FactsQuizAds && typeof window.FactsQuizAds.showBanner === 'function') {
          window.FactsQuizAds.showBanner(String(slot || ''));
        }
      } catch (e) {}
    },
    hide: function () {
      try {
        if (window.FactsQuizAds && typeof window.FactsQuizAds.hideBanner === 'function') {
          window.FactsQuizAds.hideBanner();
        }
      } catch (e) {}
    }
  };
})();
