/* PoolVue API endpoint. Uses the same protocol, hostname and port as PoolVue.
   The ASP.NET Core application is hosted at /PoolApi on that same origin.
   To change the IIS application path, edit API_PATH below. */
(function () {
  'use strict';
  var API_PATH = '/PoolApi';
  window.PoolApiConfig = Object.freeze({
    baseUrl: window.location.origin + API_PATH,
    url: function (route) {
      return this.baseUrl + (route.charAt(0) === '/' ? route : '/' + route);
    }
  });
})();
