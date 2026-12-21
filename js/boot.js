(function () {
  var d = document.documentElement;
  d.classList.add('memuat', 'memuat-nav', 'nav-tunggu');
  // Menu utama disembunyikan sampai app.js selesai mengelompokkannya; jaga-jaga bila app.js gagal berjalan.
  setTimeout(function () { d.classList.remove('nav-tunggu'); }, 3000);
  setTimeout(function () {
    if (d.classList.contains('memuat')) {
      d.classList.remove('memuat', 'memuat-nav');
      d.classList.add('gagal');
    }
  }, 20000);
})();
