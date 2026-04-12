const campaigns = [
  {
    title: "Giảm 30% in ly nhựa",
    desc: "Áp dụng cho quán cafe - trà sữa",
  }
];

const products = [
  { name: "In namecard" },
  { name: "In bao bì" },
  { name: "In ly nhựa" },
];

const heroTitle = document.getElementById("hero-title");
const heroDesc = document.getElementById("hero-desc");

if (campaigns.length > 0) {
  heroTitle.innerText = campaigns[0].title;
  heroDesc.innerText = campaigns[0].desc;
} else {
  heroTitle.innerText = "Giải pháp in ấn toàn diện";
  heroDesc.innerText = "Nhanh - Đẹp - Giá tốt";
}

const dynamicTitle = document.getElementById("dynamic-title");
const dynamicGrid = document.getElementById("dynamic-grid");

if (campaigns.length > 0) {
  dynamicTitle.innerText = "Chiến dịch nổi bật";
  campaigns.forEach(c => {
    const div = document.createElement("div");
    div.className = "card";
    div.innerText = c.title;
    dynamicGrid.appendChild(div);
  });
} else {
  dynamicTitle.innerText = "Sản phẩm nổi bật";
  products.forEach(p => {
    const div = document.createElement("div");
    div.className = "card";
    div.innerText = p.name;
    dynamicGrid.appendChild(div);
  });
}

const cards = document.querySelectorAll(".card");

const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.style.opacity = 1;
      entry.target.style.transform = "translateY(0)";
    }
  });
});

cards.forEach(card => {
  card.style.opacity = 0;
  card.style.transform = "translateY(30px)";
  observer.observe(card);
});
