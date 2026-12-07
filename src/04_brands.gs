/**
 * Brand dictionary — port of finbot/brands.py. Seed is copied from the Python source.
 * User aliases (source='user') are never overwritten by seed().
 */
var Finbot = Finbot || {};

Finbot.Brands = (function () {
  var RETAIL = 'Tiêu dùng & bán lẻ';
  var TECH = 'Công nghệ';
  var KEYBOARD = 'Bàn phím cơ';
  var ARTISAN = 'Artisan keycap';
  var OTHER_SECTOR = 'Khác';
  var SECTORS = [RETAIL, TECH, KEYBOARD, ARTISAN];
  var SEED = [["Bách Hoá Xanh", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", ["bhx", "bach hoa xanh", "bách hóa xanh"]], ["WinMart", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", ["vinmart", "win mart", "winmart+"]], ["Co.opmart", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", ["coopmart", "coop mart", "co op mart"]], ["Co.op Food", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", ["coopfood", "coop food"]], ["GO! / Big C", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", ["big c", "bigc"]], ["Lotte Mart", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", ["lottemart"]], ["AEON", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", ["aeon mall", "aeon mart"]], ["MM Mega Market", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", ["mega market", "mm mega"]], ["Emart", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", []], ["Kingfoodmart", "Tiêu dùng & bán lẻ", "Siêu thị", "an_uong", ["king food mart"]], ["Circle K", "Tiêu dùng & bán lẻ", "Cửa hàng tiện lợi", "an_uong", ["circlek"]], ["FamilyMart", "Tiêu dùng & bán lẻ", "Cửa hàng tiện lợi", "an_uong", ["family mart"]], ["7-Eleven", "Tiêu dùng & bán lẻ", "Cửa hàng tiện lợi", "an_uong", ["7eleven", "seven eleven"]], ["GS25", "Tiêu dùng & bán lẻ", "Cửa hàng tiện lợi", "an_uong", []], ["Ministop", "Tiêu dùng & bán lẻ", "Cửa hàng tiện lợi", "an_uong", []], ["Highlands Coffee", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", ["highlands", "highland coffee"]], ["Phúc Long", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", []], ["The Coffee House", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", ["tch", "coffee house"]], ["Starbucks", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", []], ["Katinat", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", []], ["Trung Nguyên", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", ["trung nguyen legend"]], ["Cộng Cà Phê", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", ["cong caphe", "cộng cafe"]], ["Phê La", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", []], ["Gong Cha", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", ["gongcha"]], ["Koi Thé", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", []], ["Mixue", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", []], ["TocoToco", "Tiêu dùng & bán lẻ", "Cà phê & trà", "do_uong", ["toco toco"]], ["KFC", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", []], ["Lotteria", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", []], ["McDonald's", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", ["mcdonald", "mcdonalds", "mc donald"]], ["Jollibee", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", []], ["Burger King", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", []], ["Popeyes", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", []], ["Texas Chicken", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", []], ["Pizza Hut", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", []], ["The Pizza Company", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", ["pizza company"]], ["Domino's Pizza", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", ["domino", "dominos"]], ["Gogi House", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", ["gogi"]], ["Kichi-Kichi", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", ["kichi"]], ["Haidilao", "Tiêu dùng & bán lẻ", "Nhà hàng & đồ ăn nhanh", "an_uong", []], ["Shopee", "Tiêu dùng & bán lẻ", "Thương mại điện tử", "mua_sam", []], ["Lazada", "Tiêu dùng & bán lẻ", "Thương mại điện tử", "mua_sam", []], ["Tiki", "Tiêu dùng & bán lẻ", "Thương mại điện tử", "mua_sam", []], ["TikTok Shop", "Tiêu dùng & bán lẻ", "Thương mại điện tử", "mua_sam", ["tiktokshop"]], ["Sendo", "Tiêu dùng & bán lẻ", "Thương mại điện tử", "mua_sam", []], ["Amazon", "Tiêu dùng & bán lẻ", "Thương mại điện tử", "mua_sam", []], ["AliExpress", "Tiêu dùng & bán lẻ", "Thương mại điện tử", "mua_sam", ["ali express"]], ["Taobao", "Tiêu dùng & bán lẻ", "Thương mại điện tử", "mua_sam", []], ["Vinamilk", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "an_uong", []], ["TH true MILK", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "an_uong", ["th truemilk", "th milk"]], ["Masan", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "an_uong", []], ["Acecook", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "an_uong", ["hảo hảo"]], ["Unilever", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "mua_sam", []], ["Nestlé", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "an_uong", ["nescafe", "milo"]], ["Coca-Cola", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "do_uong", ["coca", "coke"]], ["Pepsi", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "do_uong", ["pepsico"]], ["Kinh Đô", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "an_uong", []], ["Orion", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "an_uong", []], ["Vissan", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "an_uong", []], ["Heineken", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "giai_tri", []], ["Sabeco", "Tiêu dùng & bán lẻ", "Hàng tiêu dùng (FMCG)", "giai_tri", ["bia saigon", "bia sài gòn"]], ["Petrolimex", "Tiêu dùng & bán lẻ", "Xăng dầu", "di_chuyen", []], ["PVOIL", "Tiêu dùng & bán lẻ", "Xăng dầu", "di_chuyen", ["pv oil"]], ["Grab", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", "di_chuyen", ["grabbike", "grabcar"]], ["GrabFood", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", "an_uong", ["grab food"]], ["ShopeeFood", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", "an_uong", ["shopee food"]], ["Be Group", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", "di_chuyen", ["bebike", "becar"]], ["Xanh SM", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", "di_chuyen", ["xanhsm"]], ["Gojek", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", "di_chuyen", []], ["Giao Hàng Nhanh", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", null, ["ghn"]], ["Giao Hàng Tiết Kiệm", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", null, ["ghtk"]], ["Viettel Post", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", null, ["viettelpost"]], ["VNPost", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", null, ["vn post", "bưu điện"]], ["J&T Express", "Tiêu dùng & bán lẻ", "Gọi xe & giao hàng", null, ["jt express"]], ["Viettel", "Tiêu dùng & bán lẻ", "Viễn thông", "hoa_don", []], ["VinaPhone", "Tiêu dùng & bán lẻ", "Viễn thông", "hoa_don", []], ["MobiFone", "Tiêu dùng & bán lẻ", "Viễn thông", "hoa_don", ["mobi"]], ["Vietnamobile", "Tiêu dùng & bán lẻ", "Viễn thông", "hoa_don", []], ["VNPT", "Tiêu dùng & bán lẻ", "Viễn thông", "hoa_don", []], ["FPT Telecom", "Tiêu dùng & bán lẻ", "Viễn thông", "hoa_don", ["fpt internet"]], ["EVN", "Tiêu dùng & bán lẻ", "Điện nước", "hoa_don", ["evnhcmc", "evnhanoi"]], ["Sawaco", "Tiêu dùng & bán lẻ", "Điện nước", "hoa_don", []], ["Thế Giới Di Động", "Tiêu dùng & bán lẻ", "Chuỗi điện máy & điện thoại", "mua_sam", ["tgdd", "thegioididong"]], ["Điện Máy Xanh", "Tiêu dùng & bán lẻ", "Chuỗi điện máy & điện thoại", "mua_sam", ["dmx", "dienmayxanh"]], ["FPT Shop", "Tiêu dùng & bán lẻ", "Chuỗi điện máy & điện thoại", "mua_sam", ["fptshop"]], ["CellphoneS", "Tiêu dùng & bán lẻ", "Chuỗi điện máy & điện thoại", "mua_sam", []], ["Nguyễn Kim", "Tiêu dùng & bán lẻ", "Chuỗi điện máy & điện thoại", "mua_sam", []], ["Hoàng Hà Mobile", "Tiêu dùng & bán lẻ", "Chuỗi điện máy & điện thoại", "mua_sam", []], ["Long Châu", "Tiêu dùng & bán lẻ", "Nhà thuốc", "suc_khoe", ["fpt long chau"]], ["Pharmacity", "Tiêu dùng & bán lẻ", "Nhà thuốc", "suc_khoe", []], ["Nhà thuốc An Khang", "Tiêu dùng & bán lẻ", "Nhà thuốc", "suc_khoe", []], ["Uniqlo", "Tiêu dùng & bán lẻ", "Thời trang", "mua_sam", []], ["Zara", "Tiêu dùng & bán lẻ", "Thời trang", "mua_sam", []], ["Canifa", "Tiêu dùng & bán lẻ", "Thời trang", "mua_sam", []], ["Apple", "Công nghệ", "Điện thoại & máy tính", "mua_sam", ["iphone", "ipad", "macbook", "airpods", "imac"]], ["Samsung", "Công nghệ", "Điện thoại", "mua_sam", []], ["Xiaomi", "Công nghệ", "Điện thoại", "mua_sam", ["redmi", "poco"]], ["OPPO", "Công nghệ", "Điện thoại", "mua_sam", []], ["vivo", "Công nghệ", "Điện thoại", "mua_sam", []], ["realme", "Công nghệ", "Điện thoại", "mua_sam", []], ["Huawei", "Công nghệ", "Điện thoại & đồng hồ", "mua_sam", []], ["Honor", "Công nghệ", "Điện thoại", "mua_sam", []], ["Google Pixel", "Công nghệ", "Điện thoại", "mua_sam", ["pixel"]], ["OnePlus", "Công nghệ", "Điện thoại", "mua_sam", []], ["Nokia", "Công nghệ", "Điện thoại", "mua_sam", []], ["Sony", "Công nghệ", "Âm thanh & máy ảnh", "mua_sam", []], ["Dell", "Công nghệ", "Laptop", "mua_sam", ["alienware"]], ["HP", "Công nghệ", "Laptop", "mua_sam", []], ["Lenovo", "Công nghệ", "Laptop", "mua_sam", ["thinkpad"]], ["ASUS", "Công nghệ", "Laptop", "mua_sam", ["rog"]], ["Acer", "Công nghệ", "Laptop", "mua_sam", []], ["MSI", "Công nghệ", "Laptop", "mua_sam", []], ["LG", "Công nghệ", "Laptop & điện tử", "mua_sam", []], ["Microsoft", "Công nghệ", "Laptop", "mua_sam", []], ["Razer", "Công nghệ", "Phụ kiện", "mua_sam", []], ["Gigabyte", "Công nghệ", "Linh kiện PC", "mua_sam", ["aorus"]], ["Intel", "Công nghệ", "Linh kiện PC", "mua_sam", []], ["AMD", "Công nghệ", "Linh kiện PC", "mua_sam", ["ryzen", "radeon"]], ["NVIDIA", "Công nghệ", "Linh kiện PC", "mua_sam", ["geforce"]], ["Corsair", "Công nghệ", "Linh kiện PC", "mua_sam", []], ["Kingston", "Công nghệ", "Linh kiện PC", "mua_sam", []], ["Western Digital", "Công nghệ", "Linh kiện PC", "mua_sam", ["wd"]], ["Seagate", "Công nghệ", "Linh kiện PC", "mua_sam", []], ["Crucial", "Công nghệ", "Linh kiện PC", "mua_sam", []], ["Cooler Master", "Công nghệ", "Linh kiện PC", "mua_sam", ["coolermaster"]], ["NZXT", "Công nghệ", "Linh kiện PC", "mua_sam", []], ["Noctua", "Công nghệ", "Linh kiện PC", "mua_sam", []], ["Lian Li", "Công nghệ", "Linh kiện PC", "mua_sam", []], ["Logitech", "Công nghệ", "Phụ kiện", "mua_sam", ["logi"]], ["Anker", "Công nghệ", "Phụ kiện", "mua_sam", []], ["Baseus", "Công nghệ", "Phụ kiện", "mua_sam", []], ["Ugreen", "Công nghệ", "Phụ kiện", "mua_sam", []], ["SteelSeries", "Công nghệ", "Phụ kiện", "mua_sam", []], ["HyperX", "Công nghệ", "Phụ kiện", "mua_sam", []], ["JBL", "Công nghệ", "Âm thanh", "mua_sam", []], ["Bose", "Công nghệ", "Âm thanh", "mua_sam", []], ["Sennheiser", "Công nghệ", "Âm thanh", "mua_sam", []], ["Marshall", "Công nghệ", "Âm thanh", "mua_sam", []], ["Audio-Technica", "Công nghệ", "Âm thanh", "mua_sam", []], ["Moondrop", "Công nghệ", "Âm thanh", "mua_sam", []], ["Canon", "Công nghệ", "Máy ảnh", "mua_sam", []], ["Nikon", "Công nghệ", "Máy ảnh", "mua_sam", []], ["Fujifilm", "Công nghệ", "Máy ảnh", "mua_sam", ["fuji"]], ["GoPro", "Công nghệ", "Máy ảnh", "mua_sam", []], ["DJI", "Công nghệ", "Máy ảnh", "mua_sam", []], ["Insta360", "Công nghệ", "Máy ảnh", "mua_sam", []], ["Panasonic", "Công nghệ", "Máy ảnh & điện tử", "mua_sam", []], ["Nintendo", "Công nghệ", "Máy chơi game", "giai_tri", []], ["PlayStation", "Công nghệ", "Máy chơi game", "giai_tri", ["ps5", "ps4"]], ["Xbox", "Công nghệ", "Máy chơi game", "giai_tri", []], ["Steam Deck", "Công nghệ", "Máy chơi game", "giai_tri", []], ["Garmin", "Công nghệ", "Đồng hồ thông minh", "mua_sam", []], ["Amazfit", "Công nghệ", "Đồng hồ thông minh", "mua_sam", []], ["Keychron", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Wooting", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Akko", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Leopold", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Varmilo", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Ducky", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Filco", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Royal Kludge", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["MonsGeek", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Epomaker", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["NuPhy", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Lofree", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Glorious", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["HHKB", "Bàn phím cơ", "Bàn phím", "mua_sam", ["happy hacking"]], ["Realforce", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Mode Designs", "Bàn phím cơ", "Bàn phím", "mua_sam", ["mode keyboards"]], ["Rama Works", "Bàn phím cơ", "Bàn phím", "mua_sam", ["rama", "ramaworks"]], ["Evoworks", "Bàn phím cơ", "Bàn phím", "mua_sam", ["evo75"]], ["Wuque Studio", "Bàn phím cơ", "Bàn phím", "mua_sam", ["wuque"]], ["Owlab", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Qwertykeys", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Geonworks", "Bàn phím cơ", "Bàn phím", "mua_sam", []], ["Meletrix", "Bàn phím cơ", "Bàn phím", "mua_sam", ["zoom75", "zoom65"]], ["Gateron", "Bàn phím cơ", "Switch", "mua_sam", []], ["Cherry MX", "Bàn phím cơ", "Switch", "mua_sam", []], ["Kailh", "Bàn phím cơ", "Switch", "mua_sam", []], ["JWK", "Bàn phím cơ", "Switch", "mua_sam", []], ["Durock", "Bàn phím cơ", "Switch", "mua_sam", []], ["Outemu", "Bàn phím cơ", "Switch", "mua_sam", []], ["ZealPC", "Bàn phím cơ", "Switch", "mua_sam", ["zeal pc", "zealio"]], ["GMK", "Bàn phím cơ", "Keycap", "mua_sam", []], ["ePBT", "Bàn phím cơ", "Keycap", "mua_sam", []], ["PBTfans", "Bàn phím cơ", "Keycap", "mua_sam", []], ["Signature Plastics", "Bàn phím cơ", "Keycap", "mua_sam", []], ["Domikey", "Bàn phím cơ", "Keycap", "mua_sam", []], ["JTK", "Bàn phím cơ", "Keycap", "mua_sam", []], ["Drop.com", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", ["massdrop"]], ["NovelKeys", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", ["novel keys"]], ["KBDfans", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", ["kbd fans"]], ["CannonKeys", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", ["cannon keys"]], ["Divinikey", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", []], ["Kono Store", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", ["kono"]], ["ZFrontier", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", []], ["Dangkeebs", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", []], ["Omnitype", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", []], ["Prototypist", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", []], ["Monokei", "Bàn phím cơ", "Vendor / group-buy", "mua_sam", []], ["Dwarf Factory", "Artisan keycap", "Artisan", "mua_sam", ["dwarffactory", "df"]], ["Jelly Key", "Artisan keycap", "Artisan", "mua_sam", ["jellykey"]], ["Hot Keys Project", "Artisan keycap", "Artisan", "mua_sam", ["hotkeysproject", "hkp"]], ["Alpha Keycaps", "Artisan keycap", "Artisan", "mua_sam", ["alphakeycaps"]], ["Artkey", "Artisan keycap", "Artisan", "mua_sam", ["artkey universe"]], ["Keyforge", "Artisan keycap", "Artisan", "mua_sam", []], ["Clackeys", "Artisan keycap", "Artisan", "mua_sam", []], ["KeyKollectiv", "Artisan keycap", "Artisan", "mua_sam", []], ["Nightcaps", "Artisan keycap", "Artisan", "mua_sam", []], ["Deathcaps", "Artisan keycap", "Artisan", "mua_sam", []]];

  function Brand(name, sector, subsector, spend_category) {
    this.name = name;
    this.sector = sector;
    this.subsector = subsector || '';
    this.spend_category = spend_category || null;
  }

  function normAlias(text) {
    return Finbot.Parsing.norm(text || '').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function seedRows() {
    var out = [], seen = {};
    SEED.forEach(function (row) {
      var name = row[0], sector = row[1], sub = row[2], cat = row[3], aliases = row[4];
      [name].concat(aliases).forEach(function (alias) {
        var key = normAlias(alias);
        if (!key) return;
        if (seen[key] && seen[key] !== name) {
          throw new Error('alias ' + JSON.stringify(alias) + ' used by both ' + seen[key] + ' and ' + name);
        }
        if (!seen[key]) {
          seen[key] = name;
          out.push([key, alias, name, sector, sub, cat]);
        }
      });
    });
    return out;
  }

  function BrandBook(store) {
    this.store = store;
    this._rx = null;
    this._byAlias = {};
    this.reload();
  }

  BrandBook.prototype.seedIfNeeded = function () {
    var ver = String(seedRows().length);
    var have = this.store.getKv('brands_seed_ver');
    if (have === ver && this._byAlias && Object.keys(this._byAlias).length) return 0;
    return this.seed();
  };

  BrandBook.prototype.seed = function () {
    var existing = this.store.listBrandAliases();
    var seen = {};
    existing.forEach(function (r) { seen[r.alias_norm] = true; });
    var missing = [];
    seedRows().forEach(function (row) {
      if (seen[row[0]]) return;
      missing.push({
        alias_norm: row[0], alias: row[1], brand: row[2], sector: row[3],
        subsector: row[4], spend_category: row[5], source: 'seed'
      });
    });
    if (missing.length) {
      if (typeof this.store.appendBrandAliases === 'function') this.store.appendBrandAliases(missing);
      else {
        var self = this;
        missing.forEach(function (row) { self.store.upsertBrandAlias(row.alias_norm, row, true); });
      }
    }
    this.store.setKv('brands_seed_ver', String(seedRows().length));
    this.reload();
    return missing.length;
  };

  BrandBook.prototype.reload = function () {
    var rows = this.store.listBrandAliases();
    var self = this;
    this._byAlias = {};
    rows.forEach(function (r) {
      self._byAlias[r.alias_norm] = new Brand(r.brand, r.sector, r.subsector, r.spend_category);
    });
    var keys = Object.keys(this._byAlias).sort(function (a, b) { return b.length - a.length; });
    this._rx = keys.length
      ? new RegExp('(?<![a-z0-9])(' + keys.map(Finbot.escapeRe).join('|') + ')(?![a-z0-9])', 'g')
      : null;
  };

  BrandBook.prototype.match = function (text, excludeSectors) {
    excludeSectors = excludeSectors || [];
    if (!this._rx) return null;
    var n = normAlias(text);
    var re = new RegExp(this._rx.source, 'g');
    var m;
    while ((m = re.exec(n)) !== null) {
      var brand = this._byAlias[m[1]];
      if (excludeSectors.indexOf(brand.sector) < 0) return brand;
    }
    return null;
  };

  BrandBook.prototype.lookup = function (alias) {
    return this._byAlias[normAlias(alias)] || null;
  };

  BrandBook.prototype.byName = function (name) {
    var key = normAlias(name);
    var map = this._byAlias, k;
    for (k in map) {
      if (map.hasOwnProperty(k) && normAlias(map[k].name) === key) return map[k];
    }
    return null;
  };

  BrandBook.prototype.add = function (alias, brand, sector, subsector, spend_category) {
    var key = normAlias(alias);
    if (!key) throw new Error('empty alias');
    this.store.upsertBrandAlias(key, {
      alias_norm: key, alias: String(alias).trim(), brand: String(brand).trim(),
      sector: String(sector).trim(), subsector: String(subsector || '').trim(),
      spend_category: spend_category || null, source: 'user'
    }, false);
    this.reload();
    return key;
  };

  BrandBook.prototype.remove = function (alias) {
    var ok = this.store.deleteBrandAlias(normAlias(alias));
    this.reload();
    return ok;
  };

  BrandBook.prototype.aliasesOf = function (name) {
    var key = normAlias(name);
    var out = [];
    this.store.listBrandAliases().forEach(function (r) {
      if (normAlias(r.brand) === key) out.push(r.alias);
    });
    out.sort();
    return out;
  };

  BrandBook.prototype.stats = function () {
    var seen = {}, st = {};
    this.store.listBrandAliases().forEach(function (r) {
      var k = r.sector + '\0' + r.brand;
      if (seen[k]) return;
      seen[k] = true;
      st[r.sector] = (st[r.sector] || 0) + 1;
    });
    return st;
  };

  return {
    RETAIL: RETAIL, TECH: TECH, KEYBOARD: KEYBOARD, ARTISAN: ARTISAN,
    OTHER_SECTOR: OTHER_SECTOR, SECTORS: SECTORS, SEED: SEED,
    Brand: Brand, normAlias: normAlias, seedRows: seedRows, BrandBook: BrandBook
  };
})();
