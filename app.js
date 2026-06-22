(function() {
  'use strict';

  var DB_KEY = 'fuma_app_data';
  var DATA_VERSION = 'v2';

  function loadData() {
    try {
      var raw = localStorage.getItem(DB_KEY);
      if (raw) return JSON.parse(raw);
    } catch(e) {}
    return { timers: [], customers: [], reminders: [], records: [] };
  }

  function saveData(data) {
    localStorage.setItem(DB_KEY, JSON.stringify(data));
  }

  var data = loadData();

  var state = {
    currentPage: 'quick',
    quickStep: 1,
    selectedCustomer: null,
    selectedTreatment: null,
    selectedPart: null,
    selectedDuration: 30,
    selectedBrand: '复方利多卡因',
    timerFilter: 'active',
    recordDate: new Date(),
    currentNoteTimerId: null,
    timerInterval: null,
    notificationSupported: false,
    notificationPermission: 'default',
    alertedTimerIds: {}
  };

  var $ = function(sel) { return document.querySelector(sel); };
  var $$ = function(sel) { return document.querySelectorAll(sel); };

  var PAGE_TITLES = {
    quick: '快捷开单',
    timers: '计时列表',
    customers: '顾客卡片',
    reminders: '提醒中心',
    records: '个人记录'
  };

  function genId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
  }

  function showToast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.style.display = 'block';
    setTimeout(function() { t.style.display = 'none'; }, 2000);
  }

  function switchPage(page) {
    state.currentPage = page;
    $$('.page').forEach(function(p) { p.classList.remove('active'); });
    $('#page-' + page).classList.add('active');
    $$('.tab').forEach(function(t) { t.classList.remove('active'); });
    document.querySelector('.tab[data-page="' + page + '"]').classList.add('active');
    $('#page-title').textContent = PAGE_TITLES[page];
    if (page === 'timers') renderTimers();
    if (page === 'customers') renderCustomers();
    if (page === 'reminders') renderReminders();
    if (page === 'records') renderRecords();
  }

  function initNav() {
    $$('.tab').forEach(function(tab) {
      tab.addEventListener('click', function() {
        switchPage(this.dataset.page);
      });
    });
  }

  function findOrCreateCustomer(phone, name, room) {
    var cust = data.customers.find(function(c) { return c.phone === phone; });
    if (!cust) {
      cust = {
        id: genId(),
        phone: phone,
        name: name || phone + '号顾客',
        room: room || '',
        history: []
      };
      data.customers.push(cust);
      saveData(data);
    }
    return cust;
  }

  var DEMO_CUSTOMERS = [
    { phone: '5678', name: '王女士', room: '2号房', history: [
      { date: '2026-06-20', treatmentType: '水光', bodyPart: '面部', brand: '复方利多卡因', duration: 30, actualDuration: 28, reaction: '无', completedAt: '14:35' },
      { date: '2026-06-15', treatmentType: '光电', bodyPart: '面部', brand: 'EMLA', duration: 25, actualDuration: 30, reaction: '轻微泛红', completedAt: '16:20' }
    ]},
    { phone: '1234', name: '李女士', room: '3号房', history: [
      { date: '2026-06-19', treatmentType: '脱毛', bodyPart: '腋下', brand: '丙胺卡因', duration: 20, actualDuration: 18, reaction: '无', completedAt: '10:15' }
    ]},
    { phone: '9012', name: '张女士', room: '5号房', history: [
      { date: '2026-06-18', treatmentType: '纹绣', bodyPart: '唇部', brand: '复方利多卡因', duration: 40, actualDuration: 45, reaction: '明显红肿', completedAt: '15:50' }
    ]},
    { phone: '3456', name: '赵女士', room: '1号房', history: [] }
  ];

  function lookupCustomer(query) {
    var all = data.customers.length > 0 ? data.customers : DEMO_CUSTOMERS;
    var found = all.find(function(c) { return c.phone === query; });
    if (found && data.customers.indexOf(found) === -1) {
      data.customers.push(found);
      saveData(data);
    }
    return found || null;
  }

  function setupQuickOrder() {
    $('#btn-scan').addEventListener('click', function() {
      var demo = DEMO_CUSTOMERS[Math.floor(Math.random() * DEMO_CUSTOMERS.length)];
      var cust = lookupCustomer(demo.phone);
      showCustomerPreview(cust);
    });

    $('#btn-search-phone').addEventListener('click', function() {
      var phone = $('#input-phone').value.trim();
      if (phone.length < 4) {
        showToast('请输入4位手机号后四位');
        return;
      }
      var cust = lookupCustomer(phone);
      if (cust) {
        showCustomerPreview(cust);
      } else {
        var newCust = findOrCreateCustomer(phone, phone + '号顾客', '');
        showCustomerPreview(newCust);
      }
    });

    $('#btn-next-2').addEventListener('click', function() {
      showQuickStep(2);
    });

    $$('#treatment-tags .tag-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        $$('#treatment-tags .tag-btn').forEach(function(b) { b.classList.remove('selected'); });
        this.classList.add('selected');
        state.selectedTreatment = this.dataset.type;
        state.selectedDuration = parseInt(this.dataset.duration);
        setTimeout(function() { showQuickStep(3); }, 200);
      });
    });

    $$('#body-tags .tag-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        $$('#body-tags .tag-btn').forEach(function(b) { b.classList.remove('selected'); });
        this.classList.add('selected');
        state.selectedPart = this.dataset.part;
        setTimeout(function() { showQuickStep(4); }, 200);
      });
    });

    $('#dur-minus').addEventListener('click', function() {
      if (state.selectedDuration > 5) {
        state.selectedDuration -= 5;
        $('#dur-display').textContent = state.selectedDuration;
      }
    });

    $('#dur-plus').addEventListener('click', function() {
      if (state.selectedDuration < 120) {
        state.selectedDuration += 5;
        $('#dur-display').textContent = state.selectedDuration;
      }
    });

    $('#btn-start-timer').addEventListener('click', function() {
      startTimer();
    });
  }

  function showCustomerPreview(cust) {
    state.selectedCustomer = cust;
    var avatar = cust.name.charAt(0);
    $('#preview-avatar').textContent = avatar;
    $('#preview-name').textContent = cust.name;
    var meta = cust.room ? cust.room + ' · ' : '';
    if (cust.history && cust.history.length > 0) {
      var last = cust.history[cust.history.length - 1];
      meta += '上次敷麻' + last.duration + 'min';
      if (last.reaction && last.reaction !== '无') {
        meta += ' · ' + last.reaction;
      } else {
        meta += '无过敏';
      }
    } else {
      meta += '首次到店';
    }
    $('#preview-meta').textContent = meta;
    $('#customer-preview').style.display = 'flex';
  }

  function showQuickStep(step) {
    state.quickStep = step;
    for (var i = 1; i <= 4; i++) {
      var el = $('#quick-step-' + i);
      if (i <= step) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    }
    if (step === 4) {
      $('#cf-customer').textContent = state.selectedCustomer ? state.selectedCustomer.name : '—';
      $('#cf-treatment').textContent = state.selectedTreatment || '—';
      $('#cf-part').textContent = state.selectedPart || '—';
      $('#cf-duration').textContent = state.selectedDuration + '分钟';
      $('#dur-display').textContent = state.selectedDuration;
    }
  }

  function resetQuickOrder() {
    state.quickStep = 1;
    state.selectedCustomer = null;
    state.selectedTreatment = null;
    state.selectedPart = null;
    state.selectedDuration = 30;
    state.selectedBrand = '复方利多卡因';
    for (var i = 1; i <= 4; i++) {
      var el = $('#quick-step-' + i);
      if (i === 1) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    }
    $('#customer-preview').style.display = 'none';
    $('#input-phone').value = '';
    $$('.tag-btn').forEach(function(b) { b.classList.remove('selected'); });
    $('#cf-brand').value = '复方利多卡因';
  }

  function startTimer() {
    if (!state.selectedCustomer || !state.selectedTreatment || !state.selectedPart) {
      showToast('请完成所有步骤');
      return;
    }

    var brand = $('#cf-brand').value;
    var timer = {
      id: genId(),
      customerId: state.selectedCustomer.id,
      customerName: state.selectedCustomer.name,
      customerPhone: state.selectedCustomer.phone,
      room: state.selectedCustomer.room || '',
      treatmentType: state.selectedTreatment,
      bodyPart: state.selectedPart,
      brand: brand,
      duration: state.selectedDuration,
      addedTime: 0,
      startTime: Date.now(),
      endTime: Date.now() + state.selectedDuration * 60 * 1000,
      status: 'active',
      notes: [],
      completedTime: null,
      actualDuration: null,
      transferredTo: null
    };

    data.timers.push(timer);
    saveData(data);
    resetQuickOrder();
    showToast('敷麻计时已开始');
    switchPage('timers');
  }

  function getRemaining(timer) {
    if (timer.status !== 'active') return 0;
    var end = timer.endTime + timer.addedTime * 60 * 1000;
    var remaining = end - Date.now();
    return remaining > 0 ? remaining : 0;
  }

  function formatRemaining(ms) {
    if (ms <= 0) return '00:00';
    var totalSec = Math.ceil(ms / 1000);
    var min = Math.floor(totalSec / 60);
    var sec = totalSec % 60;
    return (min < 10 ? '0' : '') + min + ':' + (sec < 10 ? '0' : '') + sec;
  }

  function completeTimerById(id) {
    var t = data.timers.find(function(t) { return t.id === id; });
    if (!t || t.status !== 'active') return;

    t.status = 'completed';
    t.completedTime = Date.now();
    t.actualDuration = Math.round((Date.now() - t.startTime) / 60000);
    saveRecord(t, 'ok');
    updateCustomerHistory(t);

    data.reminders.forEach(function(r) {
      if (r.timerId === id && !r.confirmed) {
        r.confirmed = true;
      }
    });

    saveData(data);
  }

  function renderTimers() {
    var list = $('#timer-list');
    var empty = $('#timer-empty');
    var filtered = data.timers.filter(function(t) {
      if (state.timerFilter === 'active') return t.status === 'active';
      if (state.timerFilter === 'completed') return t.status === 'completed' || t.status === 'transferred';
      return true;
    });

    filtered.sort(function(a, b) {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      return b.startTime - a.startTime;
    });

    if (filtered.length === 0) {
      list.innerHTML = '';
      empty.style.display = 'block';
      return;
    }

    empty.style.display = 'none';
    list.innerHTML = filtered.map(function(t) {
      var remaining = getRemaining(t);
      var isOvertime = t.status === 'active' && remaining === 0;
      var totalDur = (t.duration + t.addedTime) * 60 * 1000;
      var elapsed = Date.now() - t.startTime;
      var progress = t.status === 'completed' || t.status === 'transferred' ? 100 : Math.min(100, (elapsed / totalDur) * 100);
      var notesHtml = t.notes.map(function(n) { return '<span class="timer-note-tag">' + escHtml(n) + '</span>'; }).join(' ');

      if (t.status === 'transferred') {
        var transferLabel = t.transferredTo ? '已转交 → ' + escHtml(t.transferredTo) : '已转交';
        return '<div class="timer-card transferred">' +
          '<div class="timer-top"><div class="timer-info"><h3>' + escHtml(t.customerName) + '</h3><p>' + escHtml(t.room + ' · ' + t.treatmentType + ' · ' + t.bodyPart) + '</p></div>' +
          '<div class="timer-countdown">' + transferLabel + '</div></div>' +
          (notesHtml ? '<div>' + notesHtml + '</div>' : '') +
          '</div>';
      }

      if (t.status === 'completed') {
        var completedAtStr = t.completedTime ? formatTime(new Date(t.completedTime)) + ' 揭麻' : '已完成';
        return '<div class="timer-card completed">' +
          '<div class="timer-top"><div class="timer-info"><h3>' + escHtml(t.customerName) + '</h3><p>' + escHtml(t.room + ' · ' + t.treatmentType + ' · ' + t.bodyPart) + '</p></div>' +
          '<div class="timer-countdown">' + completedAtStr + '</div></div>' +
          (notesHtml ? '<div>' + notesHtml + '</div>' : '') +
          '</div>';
      }

      var cardClass = isOvertime ? 'timer-card overtime' : 'timer-card';
      var remainLabel = isOvertime ? '已超时' : formatRemaining(remaining);

      return '<div class="' + cardClass + '" data-timer-id="' + t.id + '">' +
        '<div class="timer-top"><div class="timer-info"><h3>' + escHtml(t.customerName) + '</h3><p>' + escHtml(t.room + ' · ' + t.treatmentType + ' · ' + t.bodyPart) + '</p></div>' +
        '<div class="timer-countdown">' + remainLabel + '</div></div>' +
        '<div class="timer-progress"><div class="timer-progress-bar" style="width:' + progress.toFixed(1) + '%"></div></div>' +
        '<div class="timer-actions">' +
        '<button class="timer-action-btn act-extend" onclick="window._extendTimer(\'' + t.id + '\')">+5min 加时</button>' +
        '<button class="timer-action-btn act-complete" onclick="window._completeTimer(\'' + t.id + '\')">提前完成</button>' +
        '<button class="timer-action-btn act-transfer" onclick="window._transferTimer(\'' + t.id + '\')">转交</button>' +
        '<button class="timer-action-btn act-cancel" onclick="window._cancelTimer(\'' + t.id + '\')">取消</button>' +
        '<button class="timer-action-btn" onclick="window._noteTimer(\'' + t.id + '\')">备注</button>' +
        '</div>' +
        (notesHtml ? '<div>' + notesHtml + '</div>' : '') +
        '</div>';
    }).join('');
  }

  window._extendTimer = function(id) {
    var t = data.timers.find(function(t) { return t.id === id; });
    if (t && t.status === 'active') {
      t.addedTime += 5;
      saveData(data);
      showToast('已加时5分钟');
      renderTimers();
    }
  };

  window._completeTimer = function(id) {
    completeTimerById(id);
    showToast('已完成敷麻');
    renderTimers();
  };

  window._cancelTimer = function(id) {
    var t = data.timers.find(function(t) { return t.id === id; });
    if (t) {
      t.status = 'completed';
      t.completedTime = Date.now();
      t.actualDuration = 0;

      data.reminders.forEach(function(r) {
        if (r.timerId === id && !r.confirmed) {
          r.confirmed = true;
        }
      });

      saveData(data);
      showToast('已取消');
      renderTimers();
    }
  };

  window._transferTimer = function(id) {
    var t = data.timers.find(function(t) { return t.id === id; });
    if (!t || t.status !== 'active') return;

    var transferName = '';
    var names = ['刘护士', '陈护士', '杨护士', '周护士'];
    transferName = names[Math.floor(Math.random() * names.length)];

    t.status = 'transferred';
    t.completedTime = Date.now();
    t.actualDuration = Math.round((Date.now() - t.startTime) / 60000);
    t.transferredTo = transferName;

    data.reminders.forEach(function(r) {
      if (r.timerId === id && !r.confirmed) {
        r.confirmed = true;
      }
    });

    saveRecord(t, 'transfer');
    saveData(data);
    showToast('已转交 ' + transferName);
    renderTimers();
  };

  window._noteTimer = function(id) {
    state.currentNoteTimerId = id;
    $('#note-textarea').value = '';
    $('#modal-note').style.display = 'flex';
  };

  function setupNoteModal() {
    $('#modal-note-close').addEventListener('click', function() {
      $('#modal-note').style.display = 'none';
    });
    $('#btn-save-note').addEventListener('click', function() {
      var text = $('#note-textarea').value.trim();
      if (!text) return;
      var t = data.timers.find(function(t) { return t.id === state.currentNoteTimerId; });
      if (t) {
        t.notes.push(text);
        saveData(data);
        showToast('备注已保存');
        renderTimers();
      }
      $('#modal-note').style.display = 'none';
    });
  }

  function saveRecord(timer, type) {
    var dateStr = formatDate(new Date(timer.startTime));
    var record = {
      id: genId(),
      timerId: timer.id,
      customerName: timer.customerName,
      room: timer.room,
      treatmentType: timer.treatmentType,
      bodyPart: timer.bodyPart,
      brand: timer.brand,
      plannedDuration: timer.duration,
      addedTime: timer.addedTime,
      actualDuration: timer.actualDuration,
      type: type,
      startTime: timer.startTime,
      completedTime: timer.completedTime,
      transferredTo: timer.transferredTo || null,
      date: dateStr
    };
    data.records.push(record);
  }

  function updateCustomerHistory(timer) {
    var cust = data.customers.find(function(c) { return c.id === timer.customerId; });
    if (cust) {
      var reaction = timer.notes.find(function(n) { return n.indexOf('敏') !== -1 || n.indexOf('红') !== -1 || n.indexOf('肿') !== -1; });
      var completedAtStr = timer.completedTime ? formatTime(new Date(timer.completedTime)) : '';
      cust.history.push({
        date: formatDate(new Date()),
        treatmentType: timer.treatmentType,
        bodyPart: timer.bodyPart,
        brand: timer.brand,
        duration: timer.duration + timer.addedTime,
        actualDuration: timer.actualDuration,
        reaction: reaction || '无',
        completedAt: completedAtStr
      });
    }
  }

  function setupTimerFilters() {
    $$('.filter-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        $$('.filter-btn').forEach(function(b) { b.classList.remove('active'); });
        this.classList.add('active');
        state.timerFilter = this.dataset.filter;
        renderTimers();
      });
    });
  }

  function tickTimers() {
    if (state.currentPage === 'timers') {
      renderTimers();
    }
    checkReminders();
  }

  function checkReminders() {
    data.timers.forEach(function(t) {
      if (t.status !== 'active') return;
      var remaining = getRemaining(t);
      if (remaining <= 0) {
        var hasUnconfirmed = data.reminders.find(function(r) {
          return r.timerId === t.id && !r.confirmed;
        });
        if (!hasUnconfirmed && !state.alertedTimerIds[t.id]) {
          state.alertedTimerIds[t.id] = true;

          var reminder = {
            id: genId(),
            timerId: t.id,
            customerName: t.customerName,
            room: t.room,
            treatmentType: t.treatmentType,
            bodyPart: t.bodyPart,
            message: (t.room ? t.room + ' ' : '') + t.customerName + ' 可揭麻',
            time: Date.now(),
            confirmed: false
          };
          data.reminders.push(reminder);
          saveData(data);

          sendSystemNotification(reminder);
          triggerAlert(reminder);
        }
      }
    });
  }

  function sendSystemNotification(reminder) {
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    try {
      var title = '敷麻到时提醒';
      var body = (reminder.room ? reminder.room + ' ' : '') + reminder.customerName + ' 可揭麻（' + reminder.treatmentType + ' · ' + reminder.bodyPart + '）';
      var notification = new Notification(title, {
        body: body,
        icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">🔔</text></svg>',
        tag: 'fuma-' + reminder.timerId,
        requireInteraction: true,
        vibrate: [200, 100, 200, 100, 200]
      });

      notification.onclick = function() {
        window.focus();
        notification.close();
      };
    } catch(e) {}
  }

  function triggerAlert(reminder) {
    if (navigator.vibrate) {
      navigator.vibrate([200, 100, 200, 100, 200]);
    }

    $('#reminder-alert-title').textContent = reminder.message;
    $('#reminder-alert-sub').textContent = reminder.treatmentType + ' · ' + reminder.bodyPart + ' · 敷麻已到时';
    $('#modal-reminder').style.display = 'flex';
    setupSlideConfirm(reminder.id);

    speakAlert(reminder.message);
  }

  function speakAlert(text) {
    if ('speechSynthesis' in window) {
      var utterance = new SpeechSynthesisUtterance(text + '，请及时处理');
      utterance.lang = 'zh-CN';
      utterance.rate = 0.9;
      speechSynthesis.speak(utterance);
    }
  }

  function setupSlideConfirm(reminderId) {
    var thumb = $('#slide-thumb');
    var track = $('#slide-track');
    var isDragging = false;
    var startX = 0;
    var thumbLeft = 4;

    thumb.style.left = '4px';

    function onStart(e) {
      isDragging = true;
      startX = (e.touches ? e.touches[0].clientX : e.clientX);
      thumb.style.transition = 'none';
    }

    function onMove(e) {
      if (!isDragging) return;
      e.preventDefault();
      var clientX = (e.touches ? e.touches[0].clientX : e.clientX);
      var dx = clientX - startX;
      var maxLeft = track.offsetWidth - 52;
      thumbLeft = Math.max(4, Math.min(maxLeft, 4 + dx));
      thumb.style.left = thumbLeft + 'px';
    }

    function onEnd() {
      if (!isDragging) return;
      isDragging = false;
      thumb.style.transition = 'left 0.3s ease';
      var maxLeft = track.offsetWidth - 52;
      if (thumbLeft >= maxLeft - 20) {
        confirmReminderAndComplete(reminderId);
        thumb.style.left = '4px';
        $('#modal-reminder').style.display = 'none';
      } else {
        thumb.style.left = '4px';
      }
    }

    thumb.removeEventListener('mousedown', thumb._onStart);
    thumb.removeEventListener('touchstart', thumb._onStart);
    document.removeEventListener('mousemove', thumb._onMove);
    document.removeEventListener('touchmove', thumb._onMove);
    document.removeEventListener('mouseup', thumb._onEnd);
    document.removeEventListener('touchend', thumb._onEnd);

    thumb._onStart = onStart;
    thumb._onMove = onMove;
    thumb._onEnd = onEnd;

    thumb.addEventListener('mousedown', onStart);
    thumb.addEventListener('touchstart', onStart, { passive: false });
    document.addEventListener('mousemove', onMove);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('mouseup', onEnd);
    document.addEventListener('touchend', onEnd);

    var currentReminderId = reminderId;
    $('#btn-extend-from-reminder').onclick = function() {
      var r = data.reminders.find(function(r) { return r.id === currentReminderId; });
      if (r) {
        var t = data.timers.find(function(t) { return t.id === r.timerId; });
        if (t) {
          t.addedTime += 5;
          delete state.alertedTimerIds[t.id];

          data.reminders.forEach(function(rr) {
            if (rr.timerId === t.id && !rr.confirmed) {
              rr.confirmed = true;
            }
          });

          saveData(data);
          showToast('已加时5分钟');
        }
      }
      $('#modal-reminder').style.display = 'none';
      if (state.currentPage === 'timers') renderTimers();
      if (state.currentPage === 'reminders') renderReminders();
    };
  }

  function confirmReminderAndComplete(reminderId) {
    var r = data.reminders.find(function(r) { return r.id === reminderId; });
    if (!r) return;

    r.confirmed = true;

    var t = data.timers.find(function(t) { return t.id === r.timerId; });
    if (t && t.status === 'active') {
      t.status = 'completed';
      t.completedTime = Date.now();
      t.actualDuration = Math.round((Date.now() - t.startTime) / 60000);
      saveRecord(t, 'ok');
      updateCustomerHistory(t);
    }

    data.reminders.forEach(function(rr) {
      if (rr.timerId === r.timerId && !rr.confirmed) {
        rr.confirmed = true;
      }
    });

    delete state.alertedTimerIds[r.timerId];

    saveData(data);
    showToast('已确认揭麻，计时已结束');
    if (state.currentPage === 'timers') renderTimers();
    if (state.currentPage === 'reminders') renderReminders();
  }

  function renderCustomers() {
    var list = $('#customer-list');
    var empty = $('#customer-empty');
    var query = $('#customer-search').value.trim().toLowerCase();

    var filtered = data.customers.filter(function(c) {
      if (!query) return true;
      return c.name.toLowerCase().indexOf(query) !== -1 || c.phone.indexOf(query) !== -1;
    });

    if (filtered.length === 0 && data.customers.length === 0) {
      filtered = DEMO_CUSTOMERS.filter(function(c) {
        if (!query) return true;
        return c.name.toLowerCase().indexOf(query) !== -1 || c.phone.indexOf(query) !== -1;
      });
    }

    if (filtered.length === 0) {
      list.innerHTML = '';
      empty.style.display = 'block';
      return;
    }

    empty.style.display = 'none';
    list.innerHTML = filtered.map(function(c) {
      var lastInfo = '';
      if (c.history && c.history.length > 0) {
        var last = c.history[c.history.length - 1];
        lastInfo = '上次: ' + last.treatmentType + ' · ' + last.bodyPart;
      }
      return '<div class="customer-card-item" onclick="window._openCustomer(\'' + c.id + '\')">' +
        '<div class="cust-avatar">' + escHtml(c.name.charAt(0)) + '</div>' +
        '<div class="cust-info"><h4>' + escHtml(c.name) + '</h4><p>' + escHtml(c.room ? c.room + ' · ' + c.phone : c.phone) + '</p>' +
        (lastInfo ? '<p>' + escHtml(lastInfo) + '</p>' : '') +
        '</div><span class="cust-arrow">›</span></div>';
    }).join('');
  }

  window._openCustomer = function(id) {
    var cust = data.customers.find(function(c) { return c.id === id; });
    if (!cust) {
      cust = DEMO_CUSTOMERS.find(function(c) { return c.id === id; });
    }
    if (!cust) return;

    $('#modal-cust-name').textContent = cust.name;
    var body = $('#modal-cust-body');
    var html = '<div class="cust-detail-section"><h3>基本信息</h3>' +
      '<div class="detail-value">房号: ' + escHtml(cust.room || '未分配') + '</div>' +
      '<div class="detail-value">手机尾号: ' + escHtml(cust.phone) + '</div></div>';

    if (cust.history && cust.history.length > 0) {
      html += '<div class="cust-detail-section"><h3>敷麻历史</h3>';
      cust.history.slice().reverse().forEach(function(h) {
        html += '<div class="history-item">' +
          '<div class="hi-date">' + escHtml(h.date) + '</div>' +
          '<div class="hi-main">' + escHtml(h.treatmentType + ' · ' + h.bodyPart) + '</div>' +
          '<div class="hi-detail">麻药: ' + escHtml(h.brand) + ' | 计划: ' + h.duration + 'min | 实际: ' + h.actualDuration + 'min</div>' +
          (h.completedAt ? '<span class="hi-completed-at">' + escHtml(h.completedAt) + ' 揭麻</span>' : '') +
          (h.reaction && h.reaction !== '无' ? '<span class="hi-reaction">' + escHtml(h.reaction) + '</span>' : '') +
          '</div>';
      });
      html += '</div>';
    }

    body.innerHTML = html;
    $('#modal-customer').style.display = 'flex';
  };

  function setupCustomerModal() {
    $('#modal-cust-close').addEventListener('click', function() {
      $('#modal-customer').style.display = 'none';
    });
    $('#customer-search').addEventListener('input', function() {
      renderCustomers();
    });
  }

  function renderReminders() {
    var list = $('#reminder-list');
    var empty = $('#reminder-empty');

    var sorted = data.reminders.slice().sort(function(a, b) {
      if (a.confirmed !== b.confirmed) return a.confirmed ? 1 : -1;
      return b.time - a.time;
    });

    if (sorted.length === 0) {
      list.innerHTML = '';
      empty.style.display = 'block';
      return;
    }

    empty.style.display = 'none';
    list.innerHTML = sorted.map(function(r) {
      var timeStr = formatTime(new Date(r.time));
      var statusClass = r.confirmed ? 'done' : 'pending';
      var statusText = r.confirmed ? '已确认' : '待确认';
      var itemClass = r.confirmed ? 'reminder-item confirmed' : 'reminder-item';
      return '<div class="' + itemClass + '">' +
        '<h4>' + escHtml(r.message) + '</h4>' +
        '<p>' + escHtml(r.treatmentType + ' · ' + r.bodyPart) + '</p>' +
        '<div class="reminder-time">' + timeStr + '</div>' +
        '<span class="reminder-status ' + statusClass + '">' + statusText + '</span>' +
        '</div>';
    }).join('');
  }

  function renderRecords() {
    var dateStr = formatDate(state.recordDate);
    var todayStr = formatDate(new Date());

    if (dateStr === todayStr) {
      $('#record-date').textContent = '今日';
    } else {
      $('#record-date').textContent = dateStr;
    }

    var dayRecords = data.records.filter(function(r) { return r.date === dateStr; });
    var completed = dayRecords.filter(function(r) { return r.type === 'ok'; }).length;
    var overtime = dayRecords.filter(function(r) {
      return r.type === 'ok' && r.actualDuration > r.plannedDuration + r.addedTime;
    }).length;
    var transferred = dayRecords.filter(function(r) { return r.type === 'transfer'; }).length;

    $('#stat-completed').textContent = completed;
    $('#stat-overtime').textContent = overtime;
    $('#stat-transferred').textContent = transferred;

    var detailList = $('#record-detail-list');
    var empty = $('#record-empty');

    if (dayRecords.length === 0) {
      detailList.innerHTML = '';
      empty.style.display = 'block';
      return;
    }

    empty.style.display = 'none';
    detailList.innerHTML = dayRecords.map(function(r) {
      var dotClass = 'ok';
      if (r.type === 'transfer') dotClass = 'transfer';
      else if (r.actualDuration > r.plannedDuration + r.addedTime) dotClass = 'late';

      var timeStr = formatTime(new Date(r.startTime));
      var desc = r.customerName + ' · ' + r.treatmentType + ' · ' + r.bodyPart;
      var detail = '';
      if (r.type === 'transfer') {
        detail = '转交 → ' + escHtml(r.transferredTo || '其他护士');
        detail += ' | 计划' + r.plannedDuration + 'min';
        if (r.addedTime > 0) detail += '(+' + r.addedTime + ')';
        detail += ' | 已执行' + r.actualDuration + 'min后转交';
      } else {
        detail = '计划' + r.plannedDuration + 'min';
        if (r.addedTime > 0) detail += '(+' + r.addedTime + ')';
        detail += ' | 实际' + r.actualDuration + 'min';
        if (r.completedTime) {
          detail += ' | ' + formatTime(new Date(r.completedTime)) + '揭麻';
        }
      }

      return '<div class="record-item">' +
        '<div class="record-dot ' + dotClass + '"></div>' +
        '<div class="record-item-info"><h5>' + escHtml(desc) + '</h5><p>' + escHtml(detail) + '</p></div>' +
        '<div class="record-item-time">' + timeStr + '</div></div>';
    }).join('');
  }

  function setupRecords() {
    $('#prev-day').addEventListener('click', function() {
      var d = new Date(state.recordDate);
      d.setDate(d.getDate() - 1);
      state.recordDate = d;
      renderRecords();
    });
    $('#next-day').addEventListener('click', function() {
      var d = new Date(state.recordDate);
      d.setDate(d.getDate() + 1);
      if (d <= new Date()) {
        state.recordDate = d;
        renderRecords();
      }
    });
  }

  function formatDate(d) {
    var y = d.getFullYear();
    var m = (d.getMonth() + 1);
    var day = d.getDate();
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function formatTime(d) {
    var h = d.getHours();
    var m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function escHtml(str) {
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function checkNotificationSupport() {
    var banner = $('#notify-banner');
    var bannerText = $('#notify-banner-text');

    if (!('Notification' in window)) {
      state.notificationSupported = false;
      bannerText.textContent = '当前浏览器不支持系统通知，敷麻到时仅页面内提醒和语音播报，请保持页面在前台';
      banner.style.display = 'flex';
      return;
    }

    state.notificationSupported = true;
    state.notificationPermission = Notification.permission;

    if (Notification.permission === 'denied') {
      bannerText.textContent = '系统通知已被禁止，锁屏时无法收到敷麻到时提醒。请在浏览器设置中允许通知权限';
      banner.style.display = 'flex';
    } else if (Notification.permission === 'default') {
      Notification.requestPermission().then(function(perm) {
        state.notificationPermission = perm;
        if (perm === 'denied') {
          bannerText.textContent = '系统通知已被禁止，锁屏时无法收到敷麻到时提醒。请在浏览器设置中允许通知权限';
          banner.style.display = 'flex';
        } else {
          banner.style.display = 'none';
        }
      });
    } else {
      banner.style.display = 'none';
    }
  }

  function setupNotifyBanner() {
    $('#notify-banner-close').addEventListener('click', function() {
      $('#notify-banner').style.display = 'none';
    });
  }

  function init() {
    initNav();
    setupQuickOrder();
    setupTimerFilters();
    setupNoteModal();
    setupCustomerModal();
    setupRecords();
    setupNotifyBanner();
    checkNotificationSupport();

    var storedVersion = localStorage.getItem(DB_KEY + '_version');
    if (storedVersion !== DATA_VERSION) {
      localStorage.removeItem(DB_KEY);
      localStorage.setItem(DB_KEY + '_version', DATA_VERSION);
      data = loadData();
    }

    state.timerInterval = setInterval(tickTimers, 1000);

    if (data.customers.length === 0) {
      DEMO_CUSTOMERS.forEach(function(c) {
        var cust = findOrCreateCustomer(c.phone, c.name, c.room);
        cust.history = c.history;
      });
      saveData(data);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
