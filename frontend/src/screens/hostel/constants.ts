export const MESS_MENU: Record<string, { label: string; time: string; items: string[]; icon: string }> = {
  breakfast: { label: 'Breakfast', time: '7:30 - 9:00 AM', items: ['Poha & Hot Tea', 'Bread Butter Jam', 'Cornflakes & Milk', 'Idli Sambar', 'Boiled Eggs / Toast'], icon: '🌅' },
  lunch: { label: 'Lunch', time: '12:30 - 2:00 PM', items: ['Steamed Rice, Dal Tadka, Aloo Gobi', 'Warm Chapatis, Paneer Butter Masala', 'Curd Rice, Papad & Pickle', 'Seasonal Salad'], icon: '☀️' },
  snacks: { label: 'Snacks', time: '4:30 - 5:30 PM', items: ['Crispy Samosa & Mint Chutney', 'Biscuits & Filter Coffee/Tea', 'Assorted Pakoras'], icon: '🍵' },
  dinner: { label: 'Dinner', time: '7:30 - 9:00 PM', items: ['Jeera Rice, Punjabi Rajma', 'Tandoori Roti, Chicken Curry / Shahi Paneer', 'Veg Dum Biryani with Raita', 'Sweet: Gulab Jamun'], icon: '🌙' },
};

export const COMPLAINT_CATEGORIES = ['Plumbing', 'Electrical', 'Furniture', 'Cleanliness', 'Network/WiFi', 'Security', 'Mess', 'Other'];

export const AMENITIES_LIST = ['WiFi', 'Power Backup', 'AC', 'Mess', 'Laundry', 'Gym', 'Hot Water', 'CCTV', 'Common Room'];
