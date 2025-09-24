const { ethers } = require("hardhat");
const { getDeployedAddress, updateDeployment, loadDeployments } = require("../utils/deployments");
const { 
  waitForConfirmations,
  isValidAddress
} = require("../utils/helpers");
const { getConfig } = require("../utils/config");

async function main() {
  console.log("\n🔐 Starting StakingContract Role Transfer...\n");
  
  // Получаем деплоера и сеть
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const config = getConfig(network);
  
  console.log(`📍 Network: ${network.name}`);
  console.log(`👤 Current signer: ${deployer.address}`);
  
  try {
    // Получаем адрес контракта
    const stakingAddress = getDeployedAddress(network, "StakingContract");
    console.log(`📄 StakingContract: ${stakingAddress}`);
    
    // Получаем новые адреса (Safe multisig)
    const newAdmin = config.adminMultisig;
    const newAnnouncer = config.announcerMultisig;
    
    if (!newAdmin || !isValidAddress(newAdmin)) {
      console.log("❌ Admin multisig address not configured in .env");
      process.exit(1);
    }
    
    if (!newAnnouncer || !isValidAddress(newAnnouncer)) {
      console.log("❌ Announcer multisig address not configured in .env");
      process.exit(1);
    }
    
    console.log(`🔑 New admin (Safe): ${newAdmin}`);
    console.log(`📢 New announcer (Safe): ${newAnnouncer}`);
    
    // Подключаемся к контракту
    const StakingContract = await ethers.getContractFactory("StakingContract");
    const stakingContract = StakingContract.attach(stakingAddress);
    
    const DEFAULT_ADMIN_ROLE = await stakingContract.DEFAULT_ADMIN_ROLE();
    const ANNOUNCER_ROLE = await stakingContract.ANNOUNCER_ROLE();
    
    // Проверяем текущие роли
    const hasAdminRole = await stakingContract.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    const hasAnnouncerRole = await stakingContract.hasRole(ANNOUNCER_ROLE, deployer.address);
    const newAdminHasRole = await stakingContract.hasRole(DEFAULT_ADMIN_ROLE, newAdmin);
    const newAnnouncerHasRole = await stakingContract.hasRole(ANNOUNCER_ROLE, newAnnouncer);
    
    console.log(`\n📊 Current status:`);
    console.log(`   Deployer has admin role: ${hasAdminRole}`);
    console.log(`   Deployer has announcer role: ${hasAnnouncerRole}`);
    console.log(`   New admin has role: ${newAdminHasRole}`);
    console.log(`   New announcer has role: ${newAnnouncerHasRole}`);
    
    if (!hasAdminRole) {
      console.log("❌ Current signer doesn't have admin role");
      process.exit(1);
    }
    
    // Подтверждение от пользователя
    console.log("\n⚠️  WARNING: You are about to transfer admin rights!");
    console.log("   This action is irreversible!");
    console.log(`   Admin: ${deployer.address} -> ${newAdmin}`);
    console.log(`   Announcer: ${deployer.address} -> ${newAnnouncer}`);
    console.log("\n   Make sure the Safe multisigs are properly configured!");
    console.log("   Press Ctrl+C to cancel, or wait 10 seconds to continue...");
    
    await new Promise(resolve => setTimeout(resolve, 10000));
    
    // 1. Добавляем новый admin
    if (!newAdminHasRole) {
      console.log("\n1️⃣ Granting admin role to Safe multisig...");
      const tx1 = await stakingContract.grantRole(DEFAULT_ADMIN_ROLE, newAdmin);
      await waitForConfirmations(tx1, 1);
      console.log("   ✅ Admin role granted");
    }
    
    // 2. Добавляем новый announcer
    if (!newAnnouncerHasRole) {
      console.log("\n2️⃣ Granting announcer role to Safe multisig...");
      const tx2 = await stakingContract.grantRole(ANNOUNCER_ROLE, newAnnouncer);
      await waitForConfirmations(tx2, 1);
      console.log("   ✅ Announcer role granted");
    }
    
    // 3. Отзываем роли у деплоера
    console.log("\n3️⃣ Revoking roles from deployer...");
    console.log("   ⚠️  This will remove your access!");
    console.log("   Press Ctrl+C to keep your access, or wait 5 seconds...");
    
    await new Promise(resolve => setTimeout(resolve, 5000));
    
    // Отзываем announcer роль
    if (hasAnnouncerRole) {
      const tx3 = await stakingContract.renounceRole(ANNOUNCER_ROLE, deployer.address);
      await waitForConfirmations(tx3, 1);
      console.log("   ✅ Announcer role revoked from deployer");
    }
    
    // Отзываем admin роль
    const tx4 = await stakingContract.renounceRole(DEFAULT_ADMIN_ROLE, deployer.address);
    await waitForConfirmations(tx4, 1);
    console.log("   ✅ Admin role revoked from deployer");
    
    // Проверяем финальное состояние
    const deployerHasAdminRole = await stakingContract.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    const deployerHasAnnouncerRole = await stakingContract.hasRole(ANNOUNCER_ROLE, deployer.address);
    const safeHasAdminRole = await stakingContract.hasRole(DEFAULT_ADMIN_ROLE, newAdmin);
    const safeHasAnnouncerRole = await stakingContract.hasRole(ANNOUNCER_ROLE, newAnnouncer);
    
    console.log("\n📊 Final status:");
    console.log(`   Deployer has admin role: ${deployerHasAdminRole}`);
    console.log(`   Deployer has announcer role: ${deployerHasAnnouncerRole}`);
    console.log(`   Safe has admin role: ${safeHasAdminRole}`);
    console.log(`   Safe has announcer role: ${safeHasAnnouncerRole}`);
    
    // 4. Передаем ProxyAdmin на Safe (если есть)
    const deployments = loadDeployments(network);
    if (deployments.StakingContract && deployments.StakingContract.proxyAdmin) {
      console.log("\n4️⃣ Transferring ProxyAdmin ownership...");
      const proxyAdminAddress = deployments.StakingContract.proxyAdmin;
      console.log(`   ProxyAdmin address: ${proxyAdminAddress}`);
      
      try {
        // Получаем контракт ProxyAdmin
        const ProxyAdmin = await ethers.getContractAt("ProxyAdmin", proxyAdminAddress);
        
        // Проверяем текущего владельца
        const currentOwner = await ProxyAdmin.owner();
        console.log(`   Current owner: ${currentOwner}`);
        
        if (currentOwner.toLowerCase() === deployer.address.toLowerCase()) {
          console.log(`   Transferring to: ${newAdmin}`);
          const tx5 = await ProxyAdmin.transferOwnership(newAdmin);
          await waitForConfirmations(tx5, 1);
          console.log("   ✅ ProxyAdmin transferred to Safe multisig");
        } else if (currentOwner.toLowerCase() === newAdmin.toLowerCase()) {
          console.log("   ✅ ProxyAdmin already owned by Safe multisig");
        } else {
          console.log(`   ⚠️  ProxyAdmin owned by: ${currentOwner}`);
          console.log(`      Expected: ${deployer.address} or ${newAdmin}`);
          console.log(`      Note: ProxyAdmin might be shared between contracts`);
        }
      } catch (error) {
        console.log(`   ⚠️  Could not transfer ProxyAdmin: ${error.message}`);
        console.log(`      This is normal if ProxyAdmin was already transferred with SwapContract`);
      }
    }
    
    // Обновляем информацию о деплое
    updateDeployment(network, "StakingContract", {
      admin: newAdmin,
      announcer: newAnnouncer,
      rolesTransferred: true,
      transferredAt: new Date().toISOString()
    });
    
    console.log("\n" + "=".repeat(50));
    console.log("✅ Role transfer completed successfully!");
    console.log(`📍 Contract: ${stakingAddress}`);
    console.log(`🔑 New admin: ${newAdmin}`);
    console.log(`📢 New announcer: ${newAnnouncer}`);
    console.log("⚠️  Important: Verify access to Safe multisigs!");
    console.log("=".repeat(50) + "\n");
    
  } catch (error) {
    console.error("❌ Transfer failed:", error);
    process.exit(1);
  }
}

// Запуск скрипта
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });