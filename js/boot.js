(function () {
  var d = document.documentElement;
  d.classList.add('memuat', 'memuat-nav');
  setTimeout(function () {
    if (d.classList.contains('memuat')) {
      d.classList.remove('memuat', 'memuat-nav');
      d.classList.add('gagal');
    }
  }, 20000);
})();
