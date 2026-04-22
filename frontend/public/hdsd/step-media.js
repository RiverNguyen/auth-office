(function () {
  function getPageSlug() {
    var parts = window.location.pathname.split('/');
    var fileName = parts[parts.length - 1] || '';
    return fileName.replace(/\.html$/i, '').toLowerCase();
  }

  function getSeed(text) {
    var seed = 0;
    for (var i = 0; i < text.length; i += 1) {
      seed = (seed * 31 + text.charCodeAt(i)) >>> 0;
    }
    return seed;
  }

  var pageImageMap = {
    'dang-nhap': ['login/anh1.png', 'login/anh2.png', 'login/anh4.png'],
    'tao-van-ban-moi': ['create_docs/anh1.png', 'create_docs/anh2.png', 'create_docs/anh3.png', 'create_docs/anh4.png'],
    'doi-mat-khau': ['change_password/anh1.png', 'change_password/anh2.png', 'change_password/anh3.png', 'change_password/anh4.png'],
    'dat-lai-mat-khau': ['change_password/anh1.png', 'change_password/anh2.png', 'change_password/anh3.png', 'change_password/anh4.png'],
    'dang-xuat': ['logout/anh1.png', 'logout/anh2.png']
  };

  var pageCaptionMap = {
    'dang-nhap': 'Trang đăng nhập',
    'tao-van-ban-moi': 'Tạo văn bản mới',
    'doi-mat-khau': 'Đổi mật khẩu',
    'dat-lai-mat-khau': 'Đổi mật khẩu',
    'dang-xuat': 'Đăng xuất'
  };

  function getImageSource(seed, stepIndex, slug) {
    var pageImages = pageImageMap[slug];
    if (Array.isArray(pageImages)) {
      return '../../media/' + pageImages[stepIndex];
    }
    if (pageImages) {
      return '../../media/' + pageImages;
    }
    var poolSize = 35;
    return '../../media/image' + (((seed + stepIndex * 7) % poolSize) + 1) + '.png';
  }

  function createStepMedia(imageSrc, stepNumber, slug) {
    var figure = document.createElement('figure');
    figure.className = 'step-media';

    var img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = (pageCaptionMap[slug] || 'Minh hoa buoc ' + stepNumber);
    img.src = imageSrc;

    var caption = document.createElement('figcaption');
    caption.textContent = pageCaptionMap[slug] || 'Hinh minh hoa buoc ' + stepNumber;

    img.addEventListener('error', function () {
      figure.style.display = 'none';
    });

    figure.appendChild(img);
    figure.appendChild(caption);
    return figure;
  }

  function injectStepMedia() {
    var stepItems = document.querySelectorAll('#cac-buoc ol > li');
    if (!stepItems.length) {
      return;
    }

    var slug = getPageSlug();
    var seed = getSeed(slug || 'huong-dan');

    stepItems.forEach(function (li, idx) {
      if (li.querySelector('.step-media') || li.querySelector('img')) {
        return;
      }
      var imageSrc = getImageSource(seed, idx, slug);
      if (!imageSrc) {
        return;
      }
      var media = createStepMedia(imageSrc, idx + 1, slug);
      li.appendChild(media);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectStepMedia);
  } else {
    injectStepMedia();
  }
})();
