const { ethers } = require("hardhat");
const { getDeployedAddress, updateDeployment, loadDeployments } = require("../utils/deployments");
const { 
  waitForConfirmations,
  isValidAddress
} = require("../utils/helpers");
const { getConfig } = require("../utils/config");

async function main() {
  console.log("\n🔐 Starting SwapContract Role Transfer...\n");
  
  // Получаем деплоера и сеть
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const config = getConfig(network);
  
  console.log(`📍 Network: ${network.name}`);
  console.log(`👤 Current signer: ${deployer.address}`);
  
  try {
    // Получаем адрес контракта
    const swapAddress = getDeployedAddress(network, "SwapContract");
    console.log(`📄 SwapContract: ${swapAddress}`);
    
    // Получаем новые адреса (Safe multisig)
    const newAdmin = config.adminMultisig;
    const newFunding = config.fundingMultisig;
    
    if (!newAdmin || !isValidAddress(newAdmin)) {
      console.log("❌ Admin multisig address not configured in .env");
      process.exit(1);
    }
    
    if (!newFunding || !isValidAddress(newFunding)) {
      console.log("❌ Funding multisig address not configured in .env");
      process.exit(1);
    }
    
    console.log(`🔑 New admin (Safe): ${newAdmin}`);
    console.log(`💰 New funding (Safe): ${newFunding}`);
    
    // Подключаемся к контракту
    const SwapContract = await ethers.getContractFactory("SwapContract");
    const swapContract = SwapContract.attach(swapAddress);
    
    const DEFAULT_ADMIN_ROLE = await swapContract.DEFAULT_ADMIN_ROLE();
    
    // Проверяем текущие роли
    const hasAdminRole = await swapContract.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    const newAdminHasRole = await swapContract.hasRole(DEFAULT_ADMIN_ROLE, newAdmin);
    
    console.log(`\n📊 Current status:`);
    console.log(`   Deployer has admin role: ${hasAdminRole}`);
    console.log(`   New admin has role: ${newAdminHasRole}`);
    
    if (!hasAdminRole) {
      console.log("❌ Current signer doesn't have admin role");
      process.exit(1);
    }
    
    // Подтверждение от пользователя
    console.log("\n⚠️  WARNING: You are about to transfer admin rights!");
    console.log("   This action is irreversible!");
    console.log(`   Admin: ${deployer.address} -> ${newAdmin}`);
    console.log(`   Funding: will be changed to ${newFunding}`);
    console.log("\n   Make sure the Safe multisigs are properly configured!");
    console.log("   Press Ctrl+C to cancel, or wait 10 seconds to continue...");
    
    await new Promise(resolve => setTimeout(resolve, 10000));
    
    // 1. Устанавливаем новый funding address
    console.log("\n1️⃣ Setting new funding address...");
    const tx1 = await swapContract.setFundingAddress(newFunding);
    await waitForConfirmations(tx1, 1);
    console.log("   ✅ Funding address updated");
    
    // 2. Добавляем новый admin
    if (!newAdminHasRole) {
      console.log("\n2️⃣ Granting admin role to Safe multisig...");
      const tx2 = await swapContract.grantRole(DEFAULT_ADMIN_ROLE, newAdmin);
      await waitForConfirmations(tx2, 1);
      console.log("   ✅ Admin role granted");
    }
    
    // 3. Отзываем роль у деплоера (опционально)
    console.log("\n3️⃣ Revoking admin role from deployer...");
    console.log("   ⚠️  This will remove your admin access!");
    console.log("   Press Ctrl+C to keep your access, or wait 5 seconds...");
    
    await new Promise(resolve => setTimeout(resolve, 5000));
    
    const tx3 = await swapContract.renounceRole(DEFAULT_ADMIN_ROLE, deployer.address);
    await waitForConfirmations(tx3, 1);
    console.log("   ✅ Admin role revoked from deployer");
    
    // Проверяем финальное состояние
    const deployerHasRole = await swapContract.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    const safeHasRole = await swapContract.hasRole(DEFAULT_ADMIN_ROLE, newAdmin);
    const fundingAddress = await swapContract.fundingAddress();
    
    console.log("\n📊 Final status:");
    console.log(`   Deployer has admin role: ${deployerHasRole}`);
    console.log(`   Safe has admin role: ${safeHasRole}`);
    console.log(`   Funding address: ${fundingAddress}`);
    
    // 4. Передаем ProxyAdmin на Safe (если есть)
    const deployments = loadDeployments(network);
    if (deployments.SwapContract && deployments.SwapContract.proxyAdmin) {
      console.log("\n4️⃣ Transferring ProxyAdmin ownership...");
      const proxyAdminAddress = deployments.SwapContract.proxyAdmin;
      console.log(`   ProxyAdmin address: ${proxyAdminAddress}`);
      
      try {
        // Получаем контракт ProxyAdmin
        const ProxyAdmin = await ethers.getContractAt("ProxyAdmin", proxyAdminAddress);
        
        // Проверяем текущего владельца
        const currentOwner = await ProxyAdmin.owner();
        console.log(`   Current owner: ${currentOwner}`);
        
        if (currentOwner.toLowerCase() === deployer.address.toLowerCase()) {
          console.log(`   Transferring to: ${newAdmin}`);
          const tx4 = await ProxyAdmin.transferOwnership(newAdmin);
          await waitForConfirmations(tx4, 1);
          console.log("   ✅ ProxyAdmin transferred to Safe multisig");
        } else if (currentOwner.toLowerCase() === newAdmin.toLowerCase()) {
          console.log("   ✅ ProxyAdmin already owned by Safe multisig");
        } else {
          console.log(`   ⚠️  ProxyAdmin owned by: ${currentOwner}`);
          console.log(`      Expected: ${deployer.address} or ${newAdmin}`);
        }
      } catch (error) {
        console.log(`   ⚠️  Could not transfer ProxyAdmin: ${error.message}`);
        console.log(`      This might be normal if using a shared ProxyAdmin`);
      }
    }
    
    // Обновляем информацию о деплое
    updateDeployment(network, "SwapContract", {
      admin: newAdmin,
      funding: newFunding,
      rolesTransferred: true,
      transferredAt: new Date().toISOString()
    });
    
    console.log("\n" + "=".repeat(50));
    console.log("✅ Role transfer completed successfully!");
    console.log(`📍 Contract: ${swapAddress}`);
    console.log(`🔑 New admin: ${newAdmin}`);
    console.log(`💰 New funding: ${newFunding}`);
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